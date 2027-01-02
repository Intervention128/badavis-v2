<script setup lang="ts">
import { format, type EChartsCoreOption } from 'echarts/core'
import VChart from 'vue-echarts'
import type { PeriodGroup } from '#shared/graphs'
import type { TagLabel } from '#shared/tags'

// One bar per day or month, stacked by tag: what came in goes up from zero, what was spent goes down.
const props = defineProps<{
  periods: StackPeriod[]
  groups: PeriodGroup[]
  tags: TagLabel[]
  per: 'day' | 'month'
  currency: string
}>()
/** Somebody clicked on this month. Days cannot be clicked. */
const emit = defineEmits<{ select: [month: string] }>()

const stacks = computed(() => tagStacks(props.periods.map(p => p.period), props.groups, props.tags))
const legend = computed(() => stacks.value.filter((s, i, all) => all.findIndex(other => other.label === s.label && other.color === s.color) === i))
const totals = computed(() => props.periods.map(({ period }) => {
  const groups = props.groups.filter(g => g.period === period)
  return { amount: groups.reduce((sum, g) => sum + g.amount, 0), count: groups.reduce((sum, g) => sum + g.count, 0) }
}))

const title = ({ period, imported }: StackPeriod) =>
  (props.per === 'day' ? formatDate(period) : formatMonth(period)) + (imported === 'part' ? ' (incomplete)' : '')
/** What happened in a period, largest first */
const partsOf = (index: number) => stacks.value
  .flatMap(({ label, color, amounts }) => amounts[index] == null ? [] : [{ label, color, amount: amounts[index] }])
  .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))

/** First and last index of each stretch without imported data. One area each: several would show seams. */
const notImported = computed(() => {
  const stretches: [number, number][] = []
  props.periods.forEach(({ imported }, i) => {
    if (imported !== 'none') return
    const last = stretches.at(-1)
    if (last?.[1] === i - 1) last[1] = i
    else stretches.push([i, i])
  })
  return stretches
})

const option = computed<EChartsCoreOption>(() => {
  /** Per period, which stack is the outermost one above and below zero: only that one is rounded. */
  const outermost = props.periods.map((_, i) => ({
    above: stacks.value.findLastIndex(s => (s.amounts[i] ?? 0) > 0),
    below: stacks.value.findLastIndex(s => (s.amounts[i] ?? 0) < 0),
  }))
  return {
    animationDuration: 300,
    // Otherwise, bars float at wrong heights for a moment when the filter changes.
    animationDurationUpdate: 0,
    grid: { left: 8, right: 8, top: 12, bottom: 4, containLabel: true },
    tooltip: {
      ...chartTooltip,
      trigger: 'axis',
      confine: true,
      axisPointer: { type: 'shadow', shadowStyle: { color: CHART_COLORS.highlight } },
      formatter: (params: { dataIndex: number }[]) => {
        const index = params[0]!.dataIndex
        const period = props.periods[index]!
        const { amount, count } = totals.value[index]!
        const lines = [`<b>${title(period)}</b>`]
        if (count === 0) return [...lines, period.imported === 'none' ? 'Not imported' : 'No transactions'].join('<br>')
        for (const part of partsOf(index)) {
          // Tag names come from users and must not be read as HTML.
          lines.push(`${format.getTooltipMarker(part.color ?? CHART_COLORS.neutralBar)}${format.encodeHTML(part.label)}: ${formatMoney(part.amount, props.currency)}`)
        }
        lines.push(`Total: ${formatMoney(amount, props.currency)} (${formatCount(count, 'transaction')})`)
        return lines.join('<br>')
      },
    },
    xAxis: props.per === 'day'
      ? categoryAxis(props.periods.map(p => String(Number(p.period.slice(-2)))), { hideOverlap: true })
      : monthAxis(props.periods.map(p => p.period)),
    yAxis: moneyAxis(props.currency),
    series: [
      // Without data of its own, so that the zero line and the shading are there even if no bar is.
      {
        id: 'background',
        type: 'bar',
        stack: 'all',
        data: props.periods.map(() => null),
        markLine: zeroLine,
        markArea: {
          silent: true,
          itemStyle: { color: CHART_COLORS.highlight },
          data: notImported.value.map(([first, last]) => [{ xAxis: first }, { xAxis: last }]),
        },
      },
      ...stacks.value.map(({ id, label, color, amounts }, stackIndex) => ({
        id,
        name: label,
        type: 'bar',
        stack: 'all',
        barMaxWidth: MAX_BAR_WIDTH,
        color: color ?? CHART_COLORS.neutralBar,
        data: amounts.map((value, i) => ({
          value,
          itemStyle: {
            // Like in the other graphs: what is not fully imported is faded.
            opacity: props.periods[i]!.imported === 'part' ? 0.45 : 1,
            borderRadius: outermost[i]!.above === stackIndex ? [4, 4, 0, 0] : outermost[i]!.below === stackIndex ? [0, 0, 4, 4] : 0,
          },
        })),
      })),
    ],
  }
})

// The whole column can be clicked, not only the bar.
const chart = useTemplateRef<InstanceType<typeof VChart>>('chart')
function select(event: { offsetX: number, offsetY: number }) {
  const point = [event.offsetX, event.offsetY]
  if (props.per !== 'month' || !chart.value?.containPixel('grid', point)) return
  const position = chart.value.convertFromPixel('grid', point) as number[]
  const month = props.periods[position[0]!]
  if (month && month.imported !== 'none') emit('select', month.period)
}
</script>

<template>
  <div>
    <ul class="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
      <li
        v-for="{ id, label, color } in legend"
        :key="id"
        class="flex items-center gap-2"
      >
        <span
          class="size-3 shrink-0 rounded-xs"
          :style="{ background: color ?? CHART_COLORS.neutralBar }"
        />
        {{ label }}
      </li>
    </ul>
    <!-- vue-echarts always fills its parent, so the parent sets the height. -->
    <div class="h-96">
      <VChart
        ref="chart"
        :class="per === 'month' ? 'cursor-pointer' : ''"
        role="img"
        :aria-label="`Transactions per ${per}, by tag`"
        :option="option"
        autoresize
        @zr:click="select"
      />
    </div>
    <GraphsChartTable
      class="mt-2"
      :columns="[per === 'day' ? 'Day' : 'Month', 'Tag', 'Amount']"
      :rows="periods.flatMap((period, i) => partsOf(i).map(part => [title(period), part.label, formatMoney(part.amount, currency)]))"
    />
  </div>
</template>
