<script setup lang="ts">
// Moves the selected month by whole years, as far as there are months.
const props = defineProps<{
  /** YYYY-MM, oldest first, without holes */
  months: string[]
}>()
const selected = defineModel<string>({ required: true })

const year = computed(() => selected.value.slice(0, 4))
function move(by: -1 | 1) {
  selected.value = sameMonthInYear(props.months, selected.value, by)
}
</script>

<template>
  <div class="flex items-center justify-between gap-4">
    <UButton
      icon="i-lucide-chevron-left"
      color="neutral"
      variant="ghost"
      size="lg"
      aria-label="Previous year"
      :disabled="year <= months[0]!.slice(0, 4)"
      @click="move(-1)"
    />
    <h2
      class="text-lg font-semibold"
      aria-live="polite"
    >
      {{ year }}
    </h2>
    <UButton
      icon="i-lucide-chevron-right"
      color="neutral"
      variant="ghost"
      size="lg"
      aria-label="Next year"
      :disabled="year >= months.at(-1)!.slice(0, 4)"
      @click="move(1)"
    />
  </div>
</template>
