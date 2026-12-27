<script setup lang="ts">
import type { AccountView } from '~/utils/account'

// What is known about the imported data itself.
defineProps<AccountView>()
</script>

<template>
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
</template>
