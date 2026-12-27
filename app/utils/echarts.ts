// ECharts with only the parts we use, and a look that matches Nuxt UI's dark mode (ADR-005).
import { BarChart, CustomChart } from 'echarts/charts'
import { GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, TooltipComponent } from 'echarts/components'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'

use([BarChart, CustomChart, GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, TooltipComponent, CanvasRenderer])

/** Canvas cannot use CSS variables; these are the zinc shades of the theme. */
export const CHART_COLORS = {
  text: '#e4e4e7',
  muted: '#a1a1aa',
  neutralBar: '#71717a',
  zeroLine: '#a1a1aa',
  grid: '#27272a',
  highlight: 'rgba(255, 255, 255, 0.06)',
  tooltip: '#27272a',
  // Checked together for contrast and colour blindness on the dark background
  income: '#0d9488',
  spending: '#ea580c',
  difference: '#a1a1aa',
  // Only what is missing stands out. The yellow is that of the warnings.
  complete: '#71717a',
  quiet: '#3f3f46',
  missing: '#fdc700',
}

export const CHART_FONT = 'Roboto, sans-serif'
export const MAX_BAR_WIDTH = 24

export const chartTooltip = {
  backgroundColor: CHART_COLORS.tooltip,
  borderWidth: 0,
  textStyle: { color: CHART_COLORS.text, fontFamily: CHART_FONT, fontSize: 13 },
}

export const zeroLine = {
  silent: true,
  symbol: 'none',
  label: { show: false },
  lineStyle: { color: CHART_COLORS.zeroLine, type: 'solid' as const, width: 1 },
  data: [{ yAxis: 0 }],
}

/** The labels stay at the bottom, even if values are negative; the zero line is drawn separately. */
export function categoryAxis(data: string[], axisLabel: object) {
  return {
    type: 'category' as const,
    data,
    axisLine: { show: false, onZero: false },
    axisTick: { show: false },
    axisLabel: { color: CHART_COLORS.muted, fontFamily: CHART_FONT, interval: 0, ...axisLabel },
  }
}

/** `months`: YYYY-MM. Beyond two years there is no room for months, so only each January shows its year. */
export function monthAxis(months: string[]) {
  const isLong = months.length > 24
  return categoryAxis(months.map((month, i) => {
    const [year, isJanuary] = [month.slice(0, 4), month.endsWith('-01')]
    if (isLong) return isJanuary ? year : ''
    return formatMonth(month, 'short') + (i === 0 || isJanuary ? `\n${year}` : '')
  }), { lineHeight: 16, hideOverlap: true })
}

export function moneyAxis(currency: string) {
  return {
    type: 'value' as const,
    axisLabel: { color: CHART_COLORS.muted, fontFamily: CHART_FONT, formatter: (cents: number) => formatMoney(Math.round(cents), currency).replace(/\.00$/, '') },
    splitLine: { lineStyle: { color: CHART_COLORS.grid } },
    // Never finer than whole cents
    minInterval: 1,
  }
}
