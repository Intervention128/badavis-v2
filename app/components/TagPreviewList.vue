<script setup lang="ts">
import type { TagPreview } from '#shared/tags'

// Shows every field a rule can use in full, so that its value can be copied into a rule.
defineProps<{ transactions: TagPreview['transactions'], currency: string }>()
</script>

<template>
  <ul class="divide-y divide-default text-sm">
    <li
      v-for="item in transactions"
      :key="item.id"
      class="py-2"
    >
      <div class="flex justify-between gap-4 text-muted">
        <span>{{ formatDate(item.bookingDate) }} · {{ item.type }}</span>
        <MoneyAmount
          :cents="item.amount"
          :currency="currency"
        />
      </div>
      <dl class="grid grid-cols-[auto_1fr] gap-x-4">
        <dt class="text-muted">
          Counterparty
        </dt>
        <dd class="min-w-0 break-words select-text">
          {{ item.counterparty || '–' }}
        </dd>
        <dt class="text-muted">
          Purpose
        </dt>
        <dd class="min-w-0 break-words select-text">
          {{ item.purpose || '–' }}
        </dd>
        <dt class="text-muted">
          IBAN
        </dt>
        <dd class="min-w-0 break-words select-text">
          {{ item.counterpartyIban || '–' }}
        </dd>
      </dl>
    </li>
  </ul>
</template>
