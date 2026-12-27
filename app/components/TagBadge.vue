<script setup lang="ts">
// The colour is only a dot, so the name stays readable with any colour.
defineProps<{ name: string, color: string, size?: 'md' | 'lg' }>()
</script>

<template>
  <UBadge
    color="neutral"
    variant="subtle"
    :size="size"
    class="max-w-48"
  >
    <span
      class="size-2 shrink-0 rounded-full"
      :style="{ backgroundColor: color }"
    />
    <span class="truncate">{{ name }}</span>
    <slot />
  </UBadge>
</template>
