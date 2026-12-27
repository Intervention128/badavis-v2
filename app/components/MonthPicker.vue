<script setup lang="ts">
// Selects one of the given months: with arrows, or by year and month after a click on the name.
const props = defineProps<{
  /** YYYY-MM, oldest first, without holes */
  months: string[]
}>()
const selected = defineModel<string>({ required: true })

const index = computed(() => props.months.indexOf(selected.value))
const open = ref(false)

/** The year shown in the popover */
const year = ref(0)
watch(open, () => {
  year.value = Number(selected.value.slice(0, 4))
})
const firstYear = computed(() => Number(props.months[0]?.slice(0, 4)))
const lastYear = computed(() => Number(props.months.at(-1)?.slice(0, 4)))
const monthsOfYear = computed(() => Array.from({ length: 12 }, (_, i) => `${year.value}-${String(i + 1).padStart(2, '0')}`))

function move(by: -1 | 1) {
  const target = props.months[index.value + by]
  if (target) selected.value = target
}

function pick(month: string) {
  selected.value = month
  open.value = false
}
</script>

<template>
  <div class="flex items-center justify-between gap-4">
    <UButton
      icon="i-lucide-chevron-left"
      color="neutral"
      variant="ghost"
      size="lg"
      aria-label="Previous month"
      :disabled="index <= 0"
      @click="move(-1)"
    />
    <UPopover v-model:open="open">
      <h2 aria-live="polite">
        <UButton
          color="neutral"
          variant="ghost"
          trailing-icon="i-lucide-chevron-down"
          class="text-lg font-semibold"
          :label="formatMonth(selected)"
        />
      </h2>
      <template #content>
        <div class="w-64 p-3">
          <div class="flex items-center justify-between">
            <UButton
              icon="i-lucide-chevron-left"
              color="neutral"
              variant="ghost"
              aria-label="Previous year"
              :disabled="year <= firstYear"
              @click="year--"
            />
            <span
              class="font-medium"
              aria-live="polite"
            >{{ year }}</span>
            <UButton
              icon="i-lucide-chevron-right"
              color="neutral"
              variant="ghost"
              aria-label="Next year"
              :disabled="year >= lastYear"
              @click="year++"
            />
          </div>
          <div class="mt-2 grid grid-cols-3 gap-1">
            <UButton
              v-for="month in monthsOfYear"
              :key="month"
              block
              :color="month === selected ? 'primary' : 'neutral'"
              :variant="month === selected ? 'solid' : 'ghost'"
              :label="formatMonth(month, 'short')"
              :aria-label="formatMonth(month)"
              :aria-pressed="month === selected"
              :disabled="!months.includes(month)"
              @click="pick(month)"
            />
          </div>
        </div>
      </template>
    </UPopover>
    <UButton
      icon="i-lucide-chevron-right"
      color="neutral"
      variant="ghost"
      size="lg"
      aria-label="Next month"
      :disabled="index === months.length - 1"
      @click="move(1)"
    />
  </div>
</template>
