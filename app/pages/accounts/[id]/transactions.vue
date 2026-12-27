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
  ...(props.graphs?.tags ?? []).map(({ id, name, color }) => ({ value: id, label: name, color })),
  { value: UNTAGGED, label: 'Untagged', color: CHART_COLORS.neutralBar },
])
/** ?tag=<id>&tag=untagged, without tags that were deleted in the meantime */
const tags = computed({
  get: () => tagItems.value.map(item => item.value).filter(value => [route.query.tag].flat().includes(value)),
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
        <div class="flex flex-wrap items-center gap-x-6 gap-y-3">
          <USelectMenu
            v-model="tags"
            multiple
            clear
            value-key="value"
            :items="tagItems"
            icon="i-lucide-tags"
            placeholder="All tags"
            aria-label="Filter by tags"
            class="w-72"
          >
            <template #item-leading="{ item }">
              <span
                class="mt-1.5 size-2 shrink-0 rounded-full"
                :style="{ backgroundColor: item.color }"
              />
            </template>
          </USelectMenu>
          <USwitch
            v-if="month"
            v-model="allMonths"
            label="All months"
          />
          <p
            v-if="firstPage"
            class="ml-auto text-sm text-muted"
            aria-live="polite"
          >
            Showing {{ transactions.length }} of {{ firstPage.count }}
          </p>
        </div>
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
