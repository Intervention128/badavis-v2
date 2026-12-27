<script setup lang="ts">
import type { AccountView } from '~/utils/account'

// What is known about the imported data itself.
defineProps<AccountView>()
</script>

<template>
  <div class="space-y-6">
    <UCard v-if="graphs && graphs.periods.length > 0">
      <template #header>
        <h2 class="font-medium">
          Missing data
        </h2>
      </template>
      <GraphsDataTimeline
        :periods="graphs.periods"
        :currency="data.account.currency"
      />
    </UCard>

    <UCard v-if="graphs && data.transactionCount > 0">
      <template #header>
        <h2 class="font-medium">
          Untagged transactions
        </h2>
      </template>
      <GraphsUntaggedChart
        :months="graphs.months"
        :currency="data.account.currency"
        :transactions-path="`/accounts/${data.account.id}/transactions`"
      />
    </UCard>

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
  </div>
</template>
