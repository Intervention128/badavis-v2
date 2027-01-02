<script setup lang="ts">
import type { FilterRequest } from '~/utils/filter'
import type { GraphData, TransactionSums } from '#shared/graphs'
import type { AccountDetails } from '#shared/account'

// The transactions of the explorer as a graph: the days of a month, or the months of a year.
const props = defineProps<{
  account: AccountDetails
  graphs: GraphData
  /** The same filter as for the list; without a month, `year` is shown */
  filter: FilterRequest
  year: string
}>()
defineEmits<{ selectMonth: [month: string] }>()

const { data: sums, error, status, refresh } = useApi<TransactionSums>(`/api/accounts/${props.account.account.id}/sums`, reactiveRequest(() => props.filter))
// The page loads the account again after an import or a change of tags.
watch(() => props.account, () => refresh())

// By the loaded data and not by the filter: until new data arrives, the old one keeps its own axis.
const month = computed(() => props.graphs.months.find(m => m.month === sums.value?.month))
const periods = computed(() => sums.value?.month
  ? daysOfMonth(sums.value.month, props.graphs.periods)
  : monthsOfYear(props.year, props.graphs.months))
const groups = computed(() => {
  const visible = new Set(periods.value.map(p => p.period))
  return sums.value?.groups.filter(g => visible.has(g.period)) ?? []
})
const count = computed(() => groups.value.reduce((sum, g) => sum + g.count, 0))
const total = computed(() => groups.value.reduce((sum, g) => sum + g.amount, 0))

const footnotes = computed(() => {
  const has = (imported: StackPeriod['imported']) => periods.value.some(p => p.imported === imported)
  const unit = sums.value?.month ? 'days' : 'months'
  return [
    has('part') ? 'Faded months are not fully imported.' : '',
    has('none') ? `Shaded ${unit} are not imported.` : '',
  ].filter(Boolean).join(' ')
})
</script>

<template>
  <ErrorAlert
    v-if="error"
    :message="serverMessage(error)"
  />
  <div
    v-else-if="sums"
    class="space-y-4"
    :class="status === 'pending' ? 'opacity-50' : ''"
  >
    <NoticeList
      v-if="month"
      :warnings="month.warnings"
      :hints="month.hints"
      warning-title="This month is incomplete"
    />
    <UEmpty
      v-if="count === 0"
      icon="i-lucide-search-x"
      title="No transactions found"
    />
    <template v-else>
      <p
        class="text-sm text-muted"
        aria-live="polite"
      >
        {{ formatCount(count, 'transaction') }}, {{ formatMoney(total, account.account.currency) }} in total
      </p>
      <GraphsStackedChart
        :periods="periods"
        :groups="groups"
        :tags="sums.tags"
        :per="sums.month ? 'day' : 'month'"
        :currency="account.account.currency"
        @select="$emit('selectMonth', $event)"
      />
      <p
        v-if="footnotes"
        class="text-sm text-muted"
      >
        {{ footnotes }}
      </p>
    </template>
  </div>
</template>
