<script setup lang="ts">
import type { GraphData } from '#shared/graphs'

const props = defineProps<{ data: GraphData, currency: string }>()

const months = computed(() => props.data.months)
/** Without a selection, the latest complete month: the current one would only show a part. */
const defaultMonth = computed(() => (months.value.findLast(m => m.isComplete) ?? months.value.at(-1))?.month ?? '')

/** The selection is part of the URL (?year=2026&month=03), so it survives a reload and can be shared. */
const route = useRoute()
const selected = computed({
  get: () => {
    const wanted = `${route.query.year}-${String(route.query.month).padStart(2, '0')}`
    return months.value.some(m => m.month === wanted) ? wanted : defaultMonth.value
  },
  set: (value) => {
    const [year, month] = value.split('-')
    // Replaces the current entry, so that "back" leaves the page instead of going through all months.
    navigateTo({ query: { ...route.query, year, month } }, { replace: true })
  },
})
const selectedIndex = computed(() => months.value.findIndex(m => m.month === selected.value))
const month = computed(() => months.value[selectedIndex.value])

/**
 * The latest twelve months, or earlier ones if the selected month is older. Always twelve, if there
 * are that many. Stays as it is while the selected month is visible: otherwise the bars would move
 * under the mouse.
 */
const firstVisible = ref(-1)
watch([selectedIndex, () => months.value.length], ([index, count], [, oldCount]) => {
  const isVisible = firstVisible.value >= 0 && index >= firstVisible.value && index < firstVisible.value + MONTHS_PER_PAGE
  if (isVisible && count === oldCount) return
  const pagesBack = Math.floor((count - 1 - index) / MONTHS_PER_PAGE)
  const end = Math.max(count - pagesBack * MONTHS_PER_PAGE, MONTHS_PER_PAGE)
  firstVisible.value = Math.max(0, end - MONTHS_PER_PAGE)
}, { immediate: true })
const visibleMonths = computed(() => months.value.slice(firstVisible.value, firstVisible.value + MONTHS_PER_PAGE))

const steps = computed(() => month.value?.from ? waterfallSteps(month.value, props.data.tags) : [])

const canGoBack = computed(() => firstVisible.value > 0)
const canGoAhead = computed(() => firstVisible.value + MONTHS_PER_PAGE < months.value.length)
function changeYear(by: -1 | 1) {
  const target = moveYear({ first: firstVisible.value, selected: selectedIndex.value, count: months.value.length }, by)
  // First, so that the watcher above finds the selected month visible and leaves the bars alone.
  firstVisible.value = target.first
  selected.value = months.value[target.selected]!.month
}
</script>

<template>
  <div
    v-if="month"
    class="space-y-6"
  >
    <UCard>
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 class="font-medium">
            Income and spending
          </h2>
          <div class="flex items-center gap-1 text-sm">
            <UButton
              icon="i-lucide-chevron-left"
              color="neutral"
              variant="ghost"
              aria-label="Previous year"
              :disabled="!canGoBack"
              @click="changeYear(-1)"
            />
            <span aria-live="polite">{{ formatMonth(visibleMonths[0]!.month) }} – {{ formatMonth(visibleMonths.at(-1)!.month) }}</span>
            <UButton
              icon="i-lucide-chevron-right"
              color="neutral"
              variant="ghost"
              aria-label="Next year"
              :disabled="!canGoAhead"
              @click="changeYear(1)"
            />
          </div>
        </div>
      </template>
      <GraphsMonthsChart
        v-model="selected"
        :months="visibleMonths"
        :currency="currency"
      />
      <p
        v-if="visibleMonths.some(m => !m.isComplete)"
        class="mt-2 text-sm text-muted"
      >
        Faded months are not fully imported.
      </p>
    </UCard>

    <UCard>
      <MonthPicker
        v-model="selected"
        :months="months.map(m => m.month)"
      />

      <NoticeList
        class="mt-4"
        :warnings="month.warnings"
        :hints="month.hints"
        warning-title="This month is incomplete"
      />
      <UEmpty
        v-if="!month.from"
        class="mt-4"
        icon="i-lucide-calendar-off"
        title="Nothing imported"
        description="There is no data for this month."
      />
      <template v-else>
        <GraphsWaterfallChart
          class="mt-4"
          :steps="steps"
          :currency="currency"
        />
        <GraphsChartTable
          class="mt-2"
          :columns="['Step', 'Amount', 'Balance']"
          :rows="steps.map(step => [
            step.label,
            step.kind === 'balance' ? '' : formatMoney(step.amount, currency),
            formatMoney(step.end, currency),
          ])"
        />
      </template>
    </UCard>
  </div>
</template>
