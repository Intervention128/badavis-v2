<script setup lang="ts">
import { MAX_SEARCH } from '#shared/transactions'

// The search field of the transaction explorer. The model follows once typing pauses.
const search = defineModel<string>({ required: true })

const text = ref(search.value)
let timer: ReturnType<typeof setTimeout> | undefined
watch(text, () => {
  clearTimeout(timer)
  timer = setTimeout(apply, 300)
})
onBeforeUnmount(() => clearTimeout(timer))
function apply() {
  clearTimeout(timer)
  search.value = text.value.trim()
}
function clear() {
  text.value = ''
  apply()
  focus()
}

const input = useTemplateRef('input')
function focus() {
  input.value?.inputRef?.focus()
  input.value?.inputRef?.select()
}
const wantsFocus = useSearchFocus()
onMounted(() => watch(wantsFocus, () => {
  if (!wantsFocus.value) return
  focus()
  wantsFocus.value = false
}, { immediate: true }))
</script>

<template>
  <!-- No spell check: some browsers send the text to an online service for it. -->
  <UInput
    ref="input"
    v-model="text"
    icon="i-lucide-search"
    placeholder="Search…"
    aria-label="Search counterparty and purpose"
    aria-keyshortcuts="Control+K Meta+K"
    :maxlength="MAX_SEARCH"
    spellcheck="false"
    class="w-64"
    :ui="{ trailing: 'pe-1.5' }"
    @keydown.enter="apply"
    @keydown.esc="clear"
  >
    <template #trailing>
      <UButton
        v-if="text"
        icon="i-lucide-x"
        color="neutral"
        variant="link"
        size="sm"
        aria-label="Clear the search"
        @click="clear"
      />
      <span
        v-else
        class="flex gap-0.5"
        aria-hidden="true"
      >
        <UKbd value="meta" />
        <UKbd value="K" />
      </span>
    </template>
  </UInput>
</template>
