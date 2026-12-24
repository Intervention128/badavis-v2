<script setup lang="ts">
const { data, error } = await useApi('/api/me')

useHead({ title: 'Bank accounts' })
</script>

<template>
  <div class="space-y-6">
    <ErrorAlert
      v-if="error"
      :message="serverMessage(error)"
    />

    <template v-else-if="data">
      <h1 class="text-2xl font-semibold">
        Hello, {{ data.user.displayName ?? 'there' }}
      </h1>

      <UCard>
        <template #header>
          <div class="flex items-center justify-between gap-4">
            <h2 class="font-medium">
              Bank accounts
            </h2>
            <UButton
              to="/accounts/new"
              icon="i-lucide-plus"
              label="Create new account"
            />
          </div>
        </template>

        <UEmpty
          v-if="data.accounts.length === 0"
          icon="i-lucide-landmark"
          title="No bank accounts yet"
          description="Create one from a CSV export of your bank."
        />
        <ul v-else>
          <li
            v-for="account in data.accounts"
            :key="account.id"
          >
            <ULink :to="`/accounts/${account.id}`">{{ account.name }}</ULink>
          </li>
        </ul>
      </UCard>
    </template>
  </div>
</template>
