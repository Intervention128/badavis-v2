<script setup lang="ts">
// An amount in a list: income stands out in green.
defineProps<{ cents: number, currency: string }>()
</script>

<template>
  <span
    class="shrink-0 tabular-nums"
    :class="cents > 0 ? 'text-success' : 'text-default'"
  >{{ formatMoney(cents, currency) }}</span>
</template>
