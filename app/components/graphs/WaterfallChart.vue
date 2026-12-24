<script setup lang="ts">
import type { CustomSeriesRenderItemAPI, CustomSeriesRenderItemParams } from 'echarts'
import { format, type EChartsCoreOption } from 'echarts/core'
import VChart from 'vue-echarts'
import type { WaterfallStep } from '~/utils/waterfall'

// From the balance before the month, through every tag, to the balance after it.
const props = defineProps<{ steps: WaterfallStep[], currency: string }>()

/** Narrower columns have no room for an amount; the tooltip and the table still show it. */
const MIN_LABEL_WIDTH = 68

const option = computed<EChartsCoreOption>(() => ({
  animationDuration: 300,
  grid: { left: 8, right: 8, top: 28, bottom: 4, containLabel: true },
  tooltip: {
    ...chartTooltip,
    trigger: 'item',
    formatter: ({ dataIndex }: { dataIndex: number }) => {
      const step = props.steps[dataIndex]!
      // Tag names come from users and must not be read as HTML.
      const lines = [`<b>${format.encodeHTML(step.label)}</b>`, formatMoney(step.amount, props.currency)]
      if (step.kind !== 'balance') lines.push(`Balance afterwards: ${formatMoney(step.end, props.currency)}`)
      return lines.join('<br>')
    },
  },
  xAxis: categoryAxis(props.steps.map(s => s.label), { width: 90, overflow: 'truncate', rotate: props.steps.length > 10 ? 40 : 0 }),
  yAxis: moneyAxis(props.currency),
  series: [{
    type: 'custom',
    // A custom series, because stacked bars cannot cross zero (an overdrawn account).
    renderItem: renderStep,
    encode: { x: 0, y: [1, 2] },
    data: props.steps.map((step, index) => [index, step.start, step.end]),
    markLine: zeroLine,
  }],
}))

function renderStep(_: CustomSeriesRenderItemParams, api: CustomSeriesRenderItemAPI) {
  const index = api.value(0) as number
  const step = props.steps[index]!
  const [x = 0, startY = 0] = api.coord([index, step.start])
  const [, endY = 0] = api.coord([index, step.end])
  const slot = (api.size!([1, 0]) as number[])[0]!
  const width = Math.min(slot * 0.7, 2 * MAX_BAR_WIDTH)
  const top = Math.min(startY, endY)
  const isLast = index === props.steps.length - 1

  return {
    type: 'group' as const,
    children: [
      // Invisible, so that the tooltip appears on the whole column
      { type: 'rect' as const, shape: { x: x - slot / 2, y: 0, width: slot, height: api.getHeight() }, style: { fill: 'transparent' } },
      // Connects the bar to the next one
      ...isLast
        ? []
        : [{ type: 'line' as const, silent: true, shape: { x1: x + width / 2, y1: endY, x2: x + slot - width / 2, y2: endY }, style: { stroke: CHART_COLORS.neutralBar, lineWidth: 1 } }],
      {
        type: 'rect' as const,
        // At least one pixel, so that no step disappears
        shape: { x: x - width / 2, y: top, width, height: Math.max(Math.abs(startY - endY), 1), r: 3 },
        style: step.kind === 'missing'
          ? { fill: 'transparent', stroke: CHART_COLORS.muted, lineDash: [4, 3], lineWidth: 1 }
          : { fill: step.color ?? (step.kind === 'balance' ? CHART_COLORS.text : CHART_COLORS.neutralBar) },
      },
      ...slot < MIN_LABEL_WIDTH
        ? []
        : [{
            type: 'text' as const,
            silent: true,
            style: { text: formatMoney(step.amount, props.currency), x, y: top - 6, align: 'center' as const, verticalAlign: 'bottom' as const, fill: CHART_COLORS.text, font: `12px ${CHART_FONT}` },
          }],
    ],
  }
}
</script>

<template>
  <!-- vue-echarts always fills its parent, so the parent sets the height. -->
  <div class="h-96">
    <VChart
      role="img"
      aria-label="Waterfall from the balance before the month to the balance after it"
      :option="option"
      autoresize
    />
  </div>
</template>
