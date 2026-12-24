<script setup lang="ts">
import type { ImportResult } from '#shared/import'

useHead({ title: 'Create new account' })

async function openAccount(result: ImportResult) {
  await navigateTo(`/accounts/${result.accountId}`)
}
</script>

<template>
  <UCard class="mx-auto max-w-2xl">
    <template #header>
      <h1 class="text-lg font-semibold">
        Create new account
      </h1>
      <p class="text-sm text-muted">
        Start with a first export from your bank. IBAN and currency are read from the file.
      </p>
    </template>
    <ImportForm @done="openAccount" />
  </UCard>
</template>
