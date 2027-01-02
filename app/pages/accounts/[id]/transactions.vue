<script setup lang="ts">
import { UNTAGGED, type TransactionPage } from '#shared/transactions'
import type { AccountView } from '~/utils/account'

// All transactions of a bank account, by month, tag and search. The filter is part of the URL,
// except for the search term: it would stay in the browser's history.
const props = defineProps<AccountView>()
const route = useRoute()

const months = computed(() => props.graphs?.months ?? [])
const month = useSelectedMonth(() => months.value)
/** ?all=1. The selected month stays in the URL, for the graphs. */
const allMonths = computed({
  get: () => route.query.all !== undefined,
  set: value => changeQuery({ all: value ? '1' : undefined }),
})
/** ?view=graph. Without any month, there is nothing to draw. */
const showGraph = computed(() => route.query.view === 'graph' && month.value !== '')
const views = [
  { label: 'List', icon: 'i-lucide-list', query: undefined },
  { label: 'Graph', icon: 'i-lucide-chart-column-stacked', query: 'graph' },
]
function openMonth(value: string) {
  const [year, month] = value.split('-')
  changeQuery({ year, month, all: undefined })
}

/** "Untagged" comes first: it is needed most often, to find what still lacks a tag. */
const tagItems = computed(() => [
  { id: UNTAGGED, name: 'Untagged', color: CHART_COLORS.neutralBar },
  ...props.graphs?.tags ?? [],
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
const toast = useToast()
const search = ref('')
const request = computed(() => filterRequest(query.value, search.value))
const { data: firstPage, error, status, refresh } = await useApi<TransactionPage>(url, reactiveRequest(() => request.value))
// The page loads the account again after an import or a change of tags.
watch(() => props.data, () => refresh())

const tagFormOpen = ref(false)
/** Until it is saved, the form must stay open: the page would not learn about the new tag. */
const savingTag = ref(false)
async function tagCreated() {
  tagFormOpen.value = false
  toast.add({ title: 'Tag created', color: 'success' })
  await props.refresh()
}

const morePages = shallowRef<TransactionPage[]>([])
watch(firstPage, () => {
  morePages.value = []
})
const transactions = computed(() => [firstPage.value, ...morePages.value].flatMap(page => page?.transactions ?? []))
const hasMore = computed(() => (morePages.value.at(-1) ?? firstPage.value)?.hasMore)

const loadingMore = ref(false)
async function loadMore() {
  const list = firstPage.value
  loadingMore.value = true
  try {
    const page = await api<TransactionPage>(url, { ...request.value, query: { ...query.value, after: transactions.value.at(-1)!.id } })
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
        <YearPicker
          v-if="allMonths && showGraph"
          v-model="month"
          :months="months.map(m => m.month)"
        />
        <h2
          v-else-if="allMonths || !month"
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
          <template #start>
            <TransactionSearch v-model="search" />
            <UModal
              v-if="search"
              v-model:open="tagFormOpen"
              title="New tag"
              :dismissible="false"
              :close="!savingTag"
              :ui="{ content: 'max-w-2xl' }"
            >
              <UButton
                icon="i-lucide-tag"
                color="neutral"
                variant="ghost"
                label="Create tag"
                aria-label="Create a tag from this search"
              />
              <template #body>
                <TagForm
                  v-model:saving="savingTag"
                  :account-id="data.account.id"
                  :currency="data.account.currency"
                  :search="search"
                  @saved="tagCreated"
                />
              </template>
            </UModal>
          </template>
          <div class="ml-auto flex flex-wrap items-center gap-x-6 gap-y-2">
            <p
              v-if="firstPage && !showGraph"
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
            <UFieldGroup
              v-if="month"
              role="group"
              aria-label="Show as"
              size="sm"
            >
              <UButton
                v-for="view in views"
                :key="view.label"
                color="neutral"
                :variant="showGraph === (view.query === 'graph') ? 'subtle' : 'outline'"
                :icon="view.icon"
                :label="view.label"
                :aria-pressed="showGraph === (view.query === 'graph')"
                @click="changeQuery({ view: view.query })"
              />
            </UFieldGroup>
          </div>
        </TagFilter>
      </div>
    </template>

    <TransactionGraph
      v-if="showGraph && graphs"
      :account="data"
      :graphs="graphs"
      :filter="request"
      :year="month.slice(0, 4)"
      @select-month="openMonth"
    />
    <ErrorAlert
      v-else-if="error"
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
    <!-- Also if nothing was found, where it helps most -->
    <p
      v-if="firstPage?.inOtherMonths"
      class="mt-4 text-center text-sm"
    >
      <UButton
        color="primary"
        variant="link"
        icon="i-lucide-calendar-search"
        :label="`${firstPage.inOtherMonths} more in all months`"
        @click="allMonths = true"
      />
    </p>
  </UCard>
</template>
