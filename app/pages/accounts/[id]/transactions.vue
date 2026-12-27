<script setup lang="ts">
import { UNTAGGED, type TransactionPage } from '#shared/transactions'
import type { AccountView } from '~/utils/account'

// All transactions of a bank account, by month and tag. The filter is part of the URL.
const props = defineProps<AccountView>()
const route = useRoute()

const months = computed(() => props.graphs?.months ?? [])
const month = useSelectedMonth(() => months.value)
/** ?all=1. The selected month stays in the URL, for the graphs. */
const allMonths = computed({
  get: () => route.query.all !== undefined,
  set: value => changeQuery({ all: value ? '1' : undefined }),
})

const tagItems = computed(() => [
  ...props.graphs?.tags ?? [],
  { id: UNTAGGED, name: 'Untagged', color: CHART_COLORS.neutralBar },
])
/** ?tag=<id>&tag=untagged, without tags that were deleted in the meantime */
const tags = computed({
  get: () => tagItems.value.map(tag => tag.id).filter(id => [route.query.tag].flat().includes(id)),
  set: value => changeQuery({ tag: value }),
})

function changeQuery(change: Record<string, string | string[] | undefined>) {
  navigateTo({ query: { ...route.query, ...change } }, { replace: true })
}

const url = `/api/accounts/${props.data.account.id}/transactions`
const query = computed(() => ({ month: allMonths.value ? undefined : month.value || undefined, tag: tags.value }))
const { data: firstPage, error, status, refresh } = await useApi<TransactionPage>(url, { query })
// The page loads the account again after an import or a change of tags.
watch(() => props.data, () => refresh())

const morePages = shallowRef<TransactionPage[]>([])
watch(firstPage, () => {
  morePages.value = []
})
const transactions = computed(() => [firstPage.value, ...morePages.value].flatMap(page => page?.transactions ?? []))
const hasMore = computed(() => (morePages.value.at(-1) ?? firstPage.value)?.hasMore)

const loadingMore = ref(false)
const toast = useToast()
async function loadMore() {
  const list = firstPage.value
  loadingMore.value = true
  try {
    const page = await api<TransactionPage>(url, { query: { ...query.value, after: transactions.value.at(-1)!.id } })
    // The filter may have changed in the meantime.
    if (firstPage.value === list) morePages.value = [...morePages.value, page]
  }
  catch (e) {
    toast.add({ title: serverMessage(e), color: 'error' })
  }
  finally {
    loadingMore.value = false
  }
}
</script>

<template>
  <UCard>
    <template #header>
      <div class="space-y-4">
        <h2
          v-if="allMonths || !month"
          class="py-1.5 text-center text-lg font-semibold"
        >
          All months
        </h2>
        <MonthPicker
          v-else
          v-model="month"
          :months="months.map(m => m.month)"
        />
        <TagFilter
          v-model="tags"
          :tags="tagItems"
        >
          <div class="ml-auto flex items-center gap-6">
            <p
              v-if="firstPage"
              class="text-sm text-muted"
              aria-live="polite"
            >
              Showing {{ transactions.length }} of {{ firstPage.count }}
            </p>
            <USwitch
              v-if="month"
              v-model="allMonths"
              label="All months"
            />
          </div>
        </TagFilter>
      </div>
    </template>

    <ErrorAlert
      v-if="error"
      :message="serverMessage(error)"
    />
    <UEmpty
      v-else-if="transactions.length === 0"
      icon="i-lucide-search-x"
      title="No transactions found"
    />
    <div
      v-else
      :class="status === 'pending' ? 'opacity-50' : ''"
    >
      <TransactionList
        :transactions="transactions"
        :currency="data.account.currency"
      />
      <UButton
        v-if="hasMore"
        class="mt-4"
        color="neutral"
        variant="subtle"
        block
        label="Load more"
        :loading="loadingMore"
        :disabled="status === 'pending'"
        @click="loadMore"
      />
    </div>
  </UCard>
</template>
