<script setup lang="ts">
import type { EChartsCoreOption } from 'echarts/core'
import VChart from 'vue-echarts'
import type { Month } from '#shared/graphs'

// Per month: income goes up from zero, spending goes down, and a grey bar next to it shows the difference.
const props = defineProps<{ months: Month[], currency: string }>()
const selected = defineModel<string>({ required: true })

const totals = computed(() => props.months.map((month) => {
  const { income, spending } = monthTotals(month)
  return { ...month, income, spending, difference: income + spending }
}))
const selectedIndex = computed(() => props.months.findIndex(m => m.month === selected.value))

const option = computed<EChartsCoreOption>(() => {
  const series = (name: string, color: string, stack: string, key: 'income' | 'spending' | 'difference') => ({
    name,
    type: 'bar',
    stack,
    barGap: '15%',
    barMaxWidth: MAX_BAR_WIDTH,
    color,
    // Months that are not fully imported are faded.
    data: totals.value.map(t => ({
      value: t[key],
      itemStyle: { opacity: t.isComplete ? 1 : 0.45, borderRadius: t[key] > 0 ? [4, 4, 0, 0] : [0, 0, 4, 4] },
    })),
  })

  return {
    animationDuration: 300,
    grid: { left: 8, right: 8, top: 36, bottom: 4, containLabel: true },
    legend: { top: 0, right: 0, icon: 'roundRect', itemWidth: 12, itemHeight: 12, selectedMode: false, textStyle: { color: CHART_COLORS.text, fontFamily: CHART_FONT } },
    tooltip: {
      ...chartTooltip,
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: CHART_COLORS.highlight } },
      // Contains no text from users, so there is nothing to escape.
      formatter: (params: { dataIndex: number }[]) => {
        const t = totals.value[params[0]!.dataIndex]!
        if (!t.from) return `<b>${formatMonth(t.month)}</b><br>Not imported`
        return [
          `<b>${formatMonth(t.month)}</b>${t.isComplete ? '' : ' (incomplete)'}`,
          `Income: ${formatMoney(t.income, props.currency)}`,
          `Spending: ${formatMoney(t.spending, props.currency)}`,
          `Difference: ${formatMoney(t.difference, props.currency)}`,
        ].join('<br>')
      },
    },
    xAxis: categoryAxis(
      props.months.map((m, i) => i === 0 || m.month.endsWith('-01') ? `${formatMonth(m.month, 'short')}\n${m.month.slice(0, 4)}` : formatMonth(m.month, 'short')),
      { lineHeight: 16, hideOverlap: true },
    ),
    yAxis: moneyAxis(props.currency),
    series: [
      {
        ...series('Income', CHART_COLORS.income, 'total', 'income'),
        markLine: zeroLine,
        markArea: {
          silent: true,
          itemStyle: { color: CHART_COLORS.highlight },
          data: selectedIndex.value < 0 ? [] : [[{ xAxis: selectedIndex.value }, { xAxis: selectedIndex.value }]],
        },
      },
      series('Spending', CHART_COLORS.spending, 'total', 'spending'),
      series('Difference', CHART_COLORS.difference, 'difference', 'difference'),
    ],
  }
})

// The whole column can be clicked, not only the bar.
const chart = useTemplateRef<InstanceType<typeof VChart>>('chart')
function select(event: { offsetX: number, offsetY: number }) {
  const point = [event.offsetX, event.offsetY]
  if (!chart.value?.containPixel('grid', point)) return
  const position = chart.value.convertFromPixel('grid', point) as number[]
  const month = props.months[position[0]!]
  if (month) selected.value = month.month
}
</script>

<template>
  <div>
    <!-- vue-echarts always fills its parent, so the parent sets the height. -->
    <div class="h-72">
      <VChart
        ref="chart"
        class="cursor-pointer"
        role="img"
        aria-label="Income, spending and their difference per month"
        :option="option"
        autoresize
        @zr:click="select"
      />
    </div>
    <GraphsChartTable
      class="mt-2"
      :columns="['Month', 'Income', 'Spending', 'Difference']"
      :rows="totals.map(t => [
        formatMonth(t.month) + (t.isComplete ? '' : ' (incomplete)'),
        ...[t.income, t.spending, t.difference].map(cents => t.from ? formatMoney(cents, currency) : '–'),
      ])"
    />
  </div>
</template>
