<script setup lang="ts">
// Selects tags to filter by: the selected ones on top, all others in a row that scrolls sideways.
const props = defineProps<{ tags: { id: string, name: string, color: string }[] }>()
/** Ids of the selected tags */
const selected = defineModel<string[]>({ required: true })

const active = computed(() => props.tags.filter(tag => selected.value.includes(tag.id)))
const available = computed(() => props.tags.filter(tag => !selected.value.includes(tag.id)))

const root = useTemplateRef('root')
let toggled: string | undefined
function toggle(id: string) {
  toggled = id
  selected.value = selected.value.includes(id) ? selected.value.filter(other => other !== id) : [...selected.value, id]
}
// The pill has moved to the other row. The focus follows it, so that the keyboard does not start over.
watch(selected, () => {
  if (toggled) root.value?.querySelector<HTMLElement>(`[data-tag="${toggled}"]`)?.focus({ preventScroll: true })
  toggled = undefined
}, { flush: 'post' })
</script>

<template>
  <div
    ref="root"
    role="group"
    aria-label="Filter by tags"
    class="space-y-2"
  >
    <div class="flex min-h-7 flex-wrap items-center gap-2 text-sm">
      <span class="text-muted">{{ active.length > 0 ? 'Filtered by' : 'All tags' }}</span>
      <button
        v-for="tag in active"
        :key="tag.id"
        type="button"
        :data-tag="tag.id"
        :aria-label="`Remove ${tag.name} from the filter`"
        class="cursor-pointer rounded-md outline-primary hover:brightness-125 focus-visible:outline-2"
        @click="toggle(tag.id)"
      >
        <TagBadge
          :name="tag.name"
          :color="tag.color"
          size="lg"
        >
          <UIcon
            name="i-lucide-x"
            class="size-3.5 shrink-0"
          />
        </TagBadge>
      </button>
      <UButton
        v-if="active.length > 1"
        color="neutral"
        variant="link"
        size="sm"
        label="Clear"
        aria-label="Remove all tags from the filter"
        @click="selected = []"
      />
    </div>
    <!-- The padding leaves room for the focus outline, which would be cut off otherwise. -->
    <div
      v-if="available.length > 0"
      class="-mx-1 flex gap-2 overflow-x-auto p-1 pb-2 [scrollbar-width:thin]"
    >
      <button
        v-for="tag in available"
        :key="tag.id"
        type="button"
        :data-tag="tag.id"
        :aria-label="`Add ${tag.name} to the filter`"
        class="shrink-0 cursor-pointer rounded-md opacity-70 outline-primary hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2"
        @click="toggle(tag.id)"
      >
        <TagBadge
          :name="tag.name"
          :color="tag.color"
          size="lg"
        />
      </button>
    </div>
  </div>
</template>
