<script setup lang="ts">
const { loggedIn, user } = useUserSession()
const toast = useToast()

useHead({ titleTemplate: title => title ? `${title} · BADAVIS` : 'BADAVIS' })

async function logout() {
  try {
    await $fetch('/auth/logout', { method: 'POST' })
  }
  catch {
    toast.add({ title: 'Signing out failed. Please try again.', color: 'error' })
    return
  }
  // A full page load, so that nothing of the account stays in memory.
  await navigateTo('/login', { external: true })
}
</script>

<template>
  <UApp>
    <UHeader
      title="BADAVIS"
      :toggle="false"
    >
      <template #right>
        <template v-if="loggedIn">
          <span class="text-sm text-muted">{{ user?.name }}</span>
          <UButton
            icon="i-lucide-log-out"
            color="neutral"
            variant="ghost"
            aria-label="Sign out"
            @click="logout"
          />
        </template>
      </template>
    </UHeader>

    <UMain>
      <UContainer class="py-8">
        <NuxtPage />
      </UContainer>
    </UMain>
  </UApp>
</template>
