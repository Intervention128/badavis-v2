<script setup lang="ts">
import type { GraphData } from '#shared/graphs'
import type { ImportResult } from '#shared/import'

const accountId = useRoute().params.id as string
const { data, error, refresh: refreshAccount } = await useApi(`/api/accounts/${accountId}`)
const { data: graphs, error: graphsError, refresh: refreshGraphs } = await useApi<GraphData>(`/api/accounts/${accountId}/months`)
useHead({ title: () => data.value?.account.name ?? 'Bank account' })
const toast = useToast()
const importOpen = ref(false)
const importing = ref(false)
const savingTags = ref(false)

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

      <ErrorAlert
        v-if="graphsError"
        message="The graphs could not be calculated."
      />
      <GraphsAccountGraphs
        v-else-if="graphs"
        :data="graphs"
        :currency="data.account.currency"
      />

      <UCard>
        <template #header>
          <h2 class="font-medium">
            Imports
          </h2>
        </template>
        <ul class="space-y-2 text-sm">
          <li
            v-for="item in data.imports"
            :key="item.id"
            class="flex flex-wrap justify-between gap-x-4"
          >
            <span>{{ formatDate(item.from) }} – {{ formatDate(item.to) }}</span>
            <span class="text-muted">
              {{ formatMoney(item.openingBalance, data.account.currency) }} →
              {{ formatMoney(item.closingBalance, data.account.currency) }}
            </span>
          </li>
        </ul>
      </UCard>

      <UCard>
        <template #header>
          <h2 class="font-medium">
            Latest transactions
          </h2>
          <p class="text-sm text-muted">
            Showing {{ data.latestTransactions.length }} of {{ data.transactionCount }}
          </p>
        </template>
        <TransactionList
          :transactions="data.latestTransactions"
          :currency="data.account.currency"
        />
      </UCard>
    </template>
  </div>
</template>
