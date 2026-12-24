<script setup lang="ts">
import type { TagLabel } from '#shared/tags'
import type { TransactionSummary } from '#shared/transactions'

defineProps<{
  currency: string
  transactions: (TransactionSummary & { tags?: TagLabel[] })[]
}>()
</script>

<template>
  <ul class="divide-y divide-default text-sm">
    <li
      v-for="item in transactions"
      :key="item.id"
      class="flex gap-4 py-2"
    >
      <span class="w-24 shrink-0 text-muted">{{ formatDate(item.bookingDate) }}</span>
      <span class="min-w-0 grow">
        <span class="block truncate">{{ item.counterparty || item.type }}</span>
        <span class="block truncate text-muted">{{ item.purpose }}</span>
        <span
          v-if="item.tags?.length"
          class="mt-1 flex flex-wrap gap-1"
        >
          <TagBadge
            v-for="tag in item.tags"
            :key="tag.id"
            :name="tag.name"
            :color="tag.color"
          />
        </span>
      </span>
      <MoneyAmount
        :cents="item.amount"
        :currency="currency"
      />
    </li>
  </ul>
</template>
