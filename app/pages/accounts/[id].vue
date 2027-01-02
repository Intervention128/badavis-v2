<script setup lang="ts">
import type { AccountDetails } from '#shared/account'
import type { GraphData } from '#shared/graphs'
import type { ImportResult } from '#shared/import'

// Header of a bank account; its views are the pages in the folder [id].
const route = useRoute()
const accountId = route.params.id as string
const { data, error, refresh: refreshAccount } = await useApi<AccountDetails>(`/api/accounts/${accountId}`)
const { data: graphs, error: graphsError, refresh: refreshGraphs } = await useApi<GraphData>(`/api/accounts/${accountId}/months`)
useHead({ title: () => data.value?.account.name ?? 'Bank account' })
const toast = useToast()
const importOpen = ref(false)
const importing = ref(false)
const tagsOpen = ref(false)
const savingTags = ref(false)

const base = `/accounts/${accountId}`
// The query stays, so that all views show the same month.
const views = computed(() => [
  { label: 'Overview', icon: 'i-lucide-chart-column', path: base },
  { label: 'Transactions', icon: 'i-lucide-list', path: `${base}/transactions` },
  { label: 'Metadata', icon: 'i-lucide-database', path: `${base}/metadata` },
].map(({ path, ...view }) => ({ ...view, to: { path, query: route.query }, active: route.path === path })))

// The search is part of the transaction explorer. Dialogs keep the focus, and may hold unsaved input.
const wantsSearch = useSearchFocus()
defineShortcuts({
  meta_k: {
    usingInput: true,
    handler: async () => {
      if (importOpen.value || tagsOpen.value || !data.value) return
      wantsSearch.value = true
      const path = `${base}/transactions`
      if (route.path !== path) await navigateTo({ path, query: route.query })
    },
  },
})

/** After an import or a change of tags */
async function refresh() {
  await Promise.all([refreshAccount(), refreshGraphs()])
}

async function imported(result: ImportResult) {
  importOpen.value = false
  toast.add({ title: `${formatCount(result.newTransactions, 'new transaction')} imported`, color: 'success' })
  await refresh()
}
</script>

<template>
  <div class="space-y-6">
    <ErrorAlert
      v-if="error"
      :message="serverMessage(error)"
    />

    <template v-else-if="data">
      <div class="flex items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold">
            {{ data.account.name }}
          </h1>
          <p class="text-sm text-muted">
            {{ data.account.iban }}
          </p>
        </div>
        <div class="flex shrink-0 gap-2">
          <USlideover
            v-model:open="tagsOpen"
            title="Tags"
            side="right"
            :dismissible="!savingTags"
            :close="!savingTags"
            :ui="{ content: 'sm:max-w-lg' }"
          >
            <UButton
              icon="i-lucide-tags"
              color="neutral"
              variant="subtle"
              label="Tags"
            />
            <template #body>
              <TagManager
                v-model:busy="savingTags"
                :account-id="accountId"
                :currency="data.account.currency"
                :transaction-count="data.transactionCount"
                @changed="refresh"
              />
            </template>
          </USlideover>
          <UModal
            v-model:open="importOpen"
            title="Import CSV export"
            :dismissible="!importing"
            :close="!importing"
          >
            <UButton
              icon="i-lucide-import"
              label="Import"
            />
            <template #body>
              <ImportForm
                v-model:pending="importing"
                :account-id="accountId"
                @done="imported"
              />
            </template>
          </UModal>
        </div>
      </div>

      <UNavigationMenu
        :items="views"
        highlight
        class="border-b border-default"
      />

      <ErrorAlert
        v-if="graphsError"
        message="The graphs could not be calculated."
      />
      <NuxtPage
        :data="data"
        :graphs="graphs"
      />
    </template>
  </div>
</template>
