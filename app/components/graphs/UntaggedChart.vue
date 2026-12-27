<script setup lang="ts">
import type { EChartsCoreOption } from 'echarts/core'
import VChart from 'vue-echarts'
import type { Month } from '#shared/graphs'
import { UNTAGGED } from '#shared/transactions'

// Share of transactions without a tag, for all months. By number, not by amount: untagged income
// and spending have nothing to do with each other.
const props = defineProps<{ months: Month[], currency: string, transactionsPath: string }>()
const route = useRoute()

const parts = computed(() => props.months.map(month => ({ ...month, ...untaggedPart(month) })))
const untagged = computed(() => parts.value.reduce((sum, p) => sum + p.untagged, 0))
const total = computed(() => parts.value.reduce((sum, p) => sum + p.total, 0))
const allUntagged = computed(() => ({ path: props.transactionsPath, query: { ...route.query, all: '1', tag: UNTAGGED } }))

type Part = typeof parts.value[number]
const describe = (part: Part) => part.total > 0 ? formatShare(part.untagged, part.total) : part.from ? 'No transactions' : 'Not imported'

const option = computed<EChartsCoreOption>(() => ({
  animationDuration: 300,
  grid: { left: 8, right: 8, top: 12, bottom: 4, containLabel: true },
  tooltip: {
    ...chartTooltip,
    trigger: 'axis',
    axisPointer: { type: 'shadow', shadowStyle: { color: CHART_COLORS.highlight } },
    // Contains no text from users, so there is nothing to escape.
    formatter: (params: { dataIndex: number }[]) => {
      const part = parts.value[params[0]!.dataIndex]!
      const lines = [`<b>${formatMonth(part.month)}</b>${part.from && !part.isComplete ? ' (incomplete)' : ''}`]
      if (part.total === 0) return [...lines, describe(part)].join('<br>')
      lines.push(`Untagged: ${part.untagged} of ${formatCount(part.total, 'transaction')} (${describe(part)})`)
      if (part.income > 0) lines.push(`Untagged income: ${formatMoney(part.income, props.currency)}`)
      if (part.spending < 0) lines.push(`Untagged spending: ${formatMoney(part.spending, props.currency)}`)
      return lines.join('<br>')
    },
  },
  xAxis: monthAxis(props.months.map(m => m.month)),
  yAxis: {
    type: 'value',
    min: 0,
    max: 100,
    interval: 25,
    axisLabel: { color: CHART_COLORS.muted, fontFamily: CHART_FONT, formatter: '{value}%' },
    splitLine: { lineStyle: { color: CHART_COLORS.grid } },
  },
  series: [{
    type: 'bar',
    barMaxWidth: MAX_BAR_WIDTH,
    // At least visible, if there is anything untagged
    barMinHeight: 2,
    // The colour of the pseudo-tag "Untagged" (ADR-007)
    color: CHART_COLORS.neutralBar,
    itemStyle: { borderRadius: [4, 4, 0, 0] },
    data: parts.value.map(p => p.untagged > 0 ? p.untagged / p.total * 100 : null),
  }],
}))

// The whole column can be clicked, not only the bar.
const chart = useTemplateRef<InstanceType<typeof VChart>>('chart')
function openMonth(event: { offsetX: number, offsetY: number }) {
  const point = [event.offsetX, event.offsetY]
  if (!chart.value?.containPixel('grid', point)) return
  const position = chart.value.convertFromPixel('grid', point) as number[]
  const part = parts.value[position[0]!]
  if (!part?.untagged) return
  const [year, month] = part.month.split('-')
  navigateTo({ path: props.transactionsPath, query: { year, month, tag: UNTAGGED } })
}
</script>

<template>
  <div>
    <p class="mb-4 text-sm text-muted">
      <template v-if="untagged > 0">
        {{ untagged }} of {{ formatCount(total, 'transaction') }} ({{ formatShare(untagged, total) }}) have no tag.
        <ULink
          :to="allUntagged"
          class="text-primary"
        >Show all</ULink>, or click a month to see only its own.
      </template>
      <template v-else>
        Every transaction has a tag.
      </template>
    </p>
    <!-- vue-echarts always fills its parent, so the parent sets the height. -->
    <div class="h-56">
      <VChart
        ref="chart"
        class="cursor-pointer"
        role="img"
        aria-label="Share of transactions without a tag, per month"
        :option="option"
        autoresize
        @zr:click="openMonth"
      />
    </div>
    <GraphsChartTable
      class="mt-2"
      :columns="['Month', 'Untagged', 'Transactions', 'Share']"
      :rows="parts.map(p => [formatMonth(p.month), String(p.untagged), String(p.total), describe(p)])"
    />
  </div>
</template>
