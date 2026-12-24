<script setup lang="ts">
defineProps<{ message: string }>()
</script>

<template>
  <UAlert
    color="error"
    variant="subtle"
    icon="i-lucide-circle-x"
    role="alert"
    :description="message"
  />
</template>
