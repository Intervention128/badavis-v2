<script setup lang="ts">
import type { CustomSeriesRenderItemAPI, CustomSeriesRenderItemParams } from 'echarts'
import type { EChartsCoreOption } from 'echarts/core'
import VChart from 'vue-echarts'
import type { DataPeriod, DataPeriodKind } from '#shared/graphs'

// One row per year, so that even a gap of one day stays visible after many years.
const props = defineProps<{ periods: DataPeriod[], currency: string }>()

const ROW_HEIGHT = 36
const BAR_HEIGHT = 18
/** Short gaps are drawn and can be hovered over at least this wide. */
const MIN_GAP_WIDTH = 3
const MIN_HOVER_WIDTH = 14

const KINDS: Record<DataPeriodKind, { label: string, style: { fill: string, stroke?: string, lineDash?: number[], lineWidth?: number } }> = {
  complete: { label: 'Complete', style: { fill: CHART_COLORS.complete } },
  quiet: { label: 'Imported, but no transactions', style: { fill: CHART_COLORS.quiet } },
  // Drawn like "Not imported" in the waterfall
  unclear: { label: 'Not imported, balances match', style: { fill: 'transparent', stroke: CHART_COLORS.muted, lineDash: [4, 3], lineWidth: 1 } },
  missing: { label: 'Transactions missing', style: { fill: CHART_COLORS.missing } },
}
const legend = computed(() => Object.entries(KINDS).filter(([kind]) => props.periods.some(p => p.kind === kind)))

const bars = computed(() => timelineBars(props.periods))
/** All years from the first to the last import, newest first */
const years = computed(() => {
  const all = bars.value.map(bar => Number(bar.year))
  const [first, last] = [Math.min(...all), Math.max(...all)]
  return Array.from({ length: last - first + 1 }, (_, i) => String(last - i))
})
const findings = computed(() => props.periods.filter(p => p.kind !== 'complete').sort((a, b) => a.from < b.from ? 1 : -1))

const formatPeriod = ({ from, to }: DataPeriod) => from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`

const option = computed<EChartsCoreOption>(() => ({
  animation: false,
  grid: { left: 8, right: 8, top: 0, bottom: 24, containLabel: false, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
  tooltip: {
    ...chartTooltip,
    trigger: 'item',
    // Contains no text from users, so there is nothing to escape.
    formatter: ({ dataIndex }: { dataIndex: number }) => {
      const period = props.periods[bars.value[dataIndex]!.index]!
      const lines = [`<b>${KINDS[period.kind].label}</b>`, formatPeriod(period)]
      lines.push(period.days > 0 ? formatCount(period.days, 'day') : 'No day is missing, but the balances do not match')
      if (period.kind === 'missing') lines.push(`Unexplained change of the balance: ${formatMoney(period.missing, props.currency)}`)
      return lines.join('<br>')
    },
  },
  xAxis: {
    type: 'value',
    min: 0,
    max: 12,
    interval: 1,
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: {
      color: CHART_COLORS.muted,
      fontFamily: CHART_FONT,
      align: 'left',
      hideOverlap: true,
      formatter: (month: number) => month < 12 ? formatMonth(`2000-${String(month + 1).padStart(2, '0')}`, 'short') : '',
    },
    splitLine: { lineStyle: { color: CHART_COLORS.grid } },
  },
  yAxis: { ...categoryAxis(years.value, {}), inverse: true },
  series: [{
    type: 'custom',
    renderItem: renderBar,
    encode: { x: [1, 2], y: 0 },
    data: bars.value.map(bar => [bar.year, bar.start, bar.end]),
  }],
}))

function renderBar({ dataIndex }: CustomSeriesRenderItemParams, api: CustomSeriesRenderItemAPI) {
  const bar = bars.value[dataIndex]!
  const { kind } = props.periods[bar.index]!
  const row = years.value.indexOf(bar.year)
  const [startX = 0, y = 0] = api.coord([bar.start, row])
  const [endX = 0] = api.coord([bar.end, row])
  const rect = (minWidth: number, height: number) => {
    const width = Math.max(endX - startX, minWidth)
    return { x: (startX + endX - width) / 2, y: y - height / 2, width, height }
  }
  return {
    type: 'group' as const,
    children: [
      { type: 'rect' as const, shape: rect(kind === 'complete' ? 0 : MIN_HOVER_WIDTH, ROW_HEIGHT), style: { fill: 'transparent' } },
      { type: 'rect' as const, shape: rect(kind === 'complete' ? 1 : MIN_GAP_WIDTH, BAR_HEIGHT), style: KINDS[kind].style },
    ],
  }
}
</script>

<template>
  <div>
    <ul class="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
      <li
        v-for="[kind, { label, style }] in legend"
        :key="kind"
        class="flex items-center gap-2"
      >
        <span
          class="size-3 rounded-xs"
          :style="{ background: style.fill, border: style.stroke && `1px dashed ${style.stroke}` }"
        />
        {{ label }}
      </li>
    </ul>
    <!-- vue-echarts always fills its parent, so the parent sets the height. -->
    <div :style="{ height: `${years.length * ROW_HEIGHT + 24}px` }">
      <VChart
        role="img"
        aria-label="Which days are imported, and where data is missing, per year"
        :option="option"
        autoresize
      />
    </div>
    <GraphsChartTable
      v-if="findings.length > 0"
      class="mt-2"
      :columns="['Period', 'Finding', 'Days', 'Unexplained change']"
      :rows="findings.map(p => [
        formatPeriod(p),
        KINDS[p.kind].label,
        p.days > 0 ? String(p.days) : '–',
        p.kind === 'missing' ? formatMoney(p.missing, currency) : '–',
      ])"
    />
  </div>
</template>
