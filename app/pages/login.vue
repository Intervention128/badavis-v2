<script setup lang="ts">
const route = useRoute()
const MESSAGES: Record<string, string> = {
  login_failed: 'Sign-in failed. Please try again.',
  unconfirmed: 'The identity provider could not confirm your sign-in. Please reload this page later, or sign in again.',
}
const message = computed(() => MESSAGES[String(route.query.error)])

useHead({ title: 'Sign in' })
</script>

<template>
  <div class="flex justify-center pt-24">
    <UCard class="w-full max-w-sm">
      <template #header>
        <h1 class="text-lg font-semibold">
          Bank Account Data Analyser and Visualiser
        </h1>
      </template>

      <ErrorAlert
        v-if="message"
        class="mb-4"
        :message="message"
      />

      <!-- external: this is a server route that redirects to the identity provider, not a page -->
      <UButton
        to="/auth/login"
        external
        block
        size="lg"
        icon="i-lucide-log-in"
        label="Sign in"
      />
    </UCard>
  </div>
</template>
