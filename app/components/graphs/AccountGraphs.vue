<script setup lang="ts">
import type { GraphData } from '#shared/graphs'

const props = defineProps<{ data: GraphData, currency: string }>()

/** Months shown at once in the bar chart */
const PAGE_SIZE = 12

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
  const isVisible = firstVisible.value >= 0 && index >= firstVisible.value && index < firstVisible.value + PAGE_SIZE
  if (isVisible && count === oldCount) return
  const pagesBack = Math.floor((count - 1 - index) / PAGE_SIZE)
  const end = Math.max(count - pagesBack * PAGE_SIZE, PAGE_SIZE)
  firstVisible.value = Math.max(0, end - PAGE_SIZE)
}, { immediate: true })
const visibleMonths = computed(() => months.value.slice(firstVisible.value, firstVisible.value + PAGE_SIZE))

const steps = computed(() => month.value?.from ? waterfallSteps(month.value, props.data.tags) : [])

function move(by: -1 | 1) {
  const target = months.value[selectedIndex.value + by]
  if (target) selected.value = target.month
}
</script>

<template>
  <div
    v-if="month"
    class="space-y-6"
  >
    <UCard>
      <template #header>
        <h2 class="font-medium">
          Income and spending
        </h2>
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
      <div class="flex items-center justify-between gap-4">
        <UButton
          icon="i-lucide-chevron-left"
          color="neutral"
          variant="ghost"
          size="lg"
          aria-label="Previous month"
          :disabled="selectedIndex === 0"
          @click="move(-1)"
        />
        <h2
          class="text-lg font-semibold"
          aria-live="polite"
        >
          {{ formatMonth(month.month) }}
        </h2>
        <UButton
          icon="i-lucide-chevron-right"
          color="neutral"
          variant="ghost"
          size="lg"
          aria-label="Next month"
          :disabled="selectedIndex === months.length - 1"
          @click="move(1)"
        />
      </div>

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
