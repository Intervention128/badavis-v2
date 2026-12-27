<script setup lang="ts">
// Selects tags to filter by: the selected ones on top, all others in a row that scrolls sideways.
// The slot is shown next to the selected ones, on the right.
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

// The arrows next to the scrolling row: only there if not all of it fits.
const frame = useTemplateRef('frame')
const row = useTemplateRef('row')
const scroll = ref({ needed: false, atStart: true, atEnd: true })
function updateScroll() {
  if (!frame.value || !row.value) return
  const { scrollLeft, scrollWidth, clientWidth } = row.value
  scroll.value = {
    // Compared with the frame, because the arrows make the row itself narrower.
    needed: scrollWidth > frame.value.clientWidth,
    atStart: scrollLeft <= 0,
    // Browsers round these numbers differently.
    atEnd: scrollLeft + clientWidth >= scrollWidth - 1,
  }
}
function scrollRow(by: -1 | 1) {
  row.value?.scrollBy({ left: by * row.value.clientWidth * 0.8, behavior: 'smooth' })
}
watch(available, updateScroll, { flush: 'post' })
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(updateScroll)
  observer.observe(root.value!)
  updateScroll()
})
// Also when the arrows appear or disappear
watch(() => scroll.value.needed, updateScroll, { flush: 'post' })
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div
    ref="root"
    role="group"
    aria-label="Filter by tags"
    class="space-y-2"
  >
    <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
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
      <slot />
    </div>
    <!-- The padding leaves room for the focus outline, which would be cut off otherwise. -->
    <div
      v-if="available.length > 0"
      ref="frame"
      class="-mx-1 flex items-start"
    >
      <UButton
        v-if="scroll.needed"
        icon="i-lucide-chevron-left"
        color="neutral"
        variant="ghost"
        size="sm"
        class="mt-1 shrink-0"
        aria-label="Scroll tags back"
        :disabled="scroll.atStart"
        @click="scrollRow(-1)"
      />
      <div
        ref="row"
        class="flex min-w-0 grow gap-2 overflow-x-auto p-1 pb-2 [scrollbar-width:thin]"
        @scroll.passive="updateScroll"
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
      <UButton
        v-if="scroll.needed"
        icon="i-lucide-chevron-right"
        color="neutral"
        variant="ghost"
        size="sm"
        class="mt-1 shrink-0"
        aria-label="Scroll tags ahead"
        :disabled="scroll.atEnd"
        @click="scrollRow(1)"
      />
    </div>
  </div>
</template>
