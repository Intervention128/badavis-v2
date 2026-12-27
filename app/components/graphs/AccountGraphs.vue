<script setup lang="ts">
import type { GraphData } from '#shared/graphs'

const props = defineProps<{ data: GraphData, currency: string }>()

const months = computed(() => props.data.months)
const selected = useSelectedMonth(() => months.value)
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
      <div class="flex items-center justify-between gap-4">
        <UButton
          icon="i-lucide-chevron-left"
          color="neutral"
          variant="ghost"
          size="lg"
          aria-label="Previous year"
          :disabled="!canGoBack"
          @click="changeYear(-1)"
        />
        <h2
          class="text-center text-lg font-semibold"
          aria-live="polite"
        >
          {{ formatMonth(visibleMonths[0]!.month) }} – {{ formatMonth(visibleMonths.at(-1)!.month) }}
        </h2>
        <UButton
          icon="i-lucide-chevron-right"
          color="neutral"
          variant="ghost"
          size="lg"
          aria-label="Next year"
          :disabled="!canGoAhead"
          @click="changeYear(1)"
        />
      </div>
      <GraphsMonthsChart
        v-model="selected"
        class="mt-4"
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
