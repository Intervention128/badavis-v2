<script setup lang="ts">
import { MAX_TAG_NAME, MAX_TAG_PATTERN, MAX_TAG_RULES, TAG_FIELDS, type Tag, type TagField, type TagPreview, type TagRule } from '#shared/tags'

// Creates a tag, or edits the given one.
const props = defineProps<{
  accountId: string
  currency: string
  tag?: Tag
  /** For a new tag: starts with a rule that finds the same as this search */
  search?: string
}>()
const emit = defineEmits<{ saved: [] }>()
/** While this is true, the form must stay open: the page would not learn about the change. */
const saving = defineModel<boolean>('saving', { default: false })

const fieldItems = Object.entries(TAG_FIELDS).map(([value, label]) => ({ value: value as TagField, label }))
const newRule = (): TagRule => ({ field: 'counterparty', pattern: '', isRegex: false })
const firstRule = (): TagRule => props.search ? { field: 'purpose_or_counterparty', pattern: props.search, isRegex: false } : newRule()

const name = ref(props.tag?.name ?? props.search?.slice(0, MAX_TAG_NAME) ?? '')
const color = ref(props.tag?.color ?? TAG_COLORS[Math.floor(Math.random() * TAG_COLORS.length)]!.value)
const rules = ref<TagRule[]>(props.tag?.rules.map(rule => ({ ...rule })) ?? [firstRule()])

const preview = ref<TagPreview>()
const previewError = ref('')
/** false: there is no rule yet, so the preview shows the latest transactions */
const isFiltered = ref(false)
const saveError = ref('')

// Live preview: waits until typing pauses, and ignores answers that are already outdated.
let timer: ReturnType<typeof setTimeout> | undefined
let latestRequest = 0
watch(rules, () => {
  clearTimeout(timer)
  timer = setTimeout(updatePreview, 300)
}, { deep: true })
onMounted(updatePreview)
onBeforeUnmount(() => clearTimeout(timer))

async function updatePreview() {
  const request = ++latestRequest
  const filled = rules.value.filter(rule => rule.pattern.trim())
  let result: TagPreview | undefined
  let message = ''
  try {
    result = await api<TagPreview>(`/api/accounts/${props.accountId}/tags/preview`, { method: 'POST', body: { rules: filled } })
  }
  catch (error) {
    message = serverMessage(error)
  }
  if (request !== latestRequest) return
  preview.value = result
  previewError.value = message
  isFiltered.value = filled.length > 0
}

async function save() {
  saving.value = true
  saveError.value = ''
  try {
    const url = `/api/accounts/${props.accountId}/tags`
    await api(props.tag ? `${url}/${props.tag.id}` : url, {
      method: props.tag ? 'PUT' : 'POST',
      body: { name: name.value, color: color.value, rules: rules.value },
    })
    emit('saved')
  }
  catch (error) {
    saveError.value = serverMessage(error)
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <form
    class="space-y-5"
    @submit.prevent="save"
  >
    <UFormField
      label="Name"
      required
    >
      <UInput
        v-model="name"
        placeholder="e.g. Groceries"
        :maxlength="MAX_TAG_NAME"
        required
        class="w-full"
      />
    </UFormField>

    <fieldset>
      <legend class="mb-2 text-sm font-medium">
        Colour
      </legend>
      <div class="flex flex-wrap items-center gap-2">
        <button
          v-for="option in TAG_COLORS"
          :key="option.value"
          type="button"
          class="size-7 rounded-full ring-offset-2 ring-offset-default focus-visible:ring-2"
          :class="color === option.value ? 'ring-2 ring-inverted' : ''"
          :style="{ backgroundColor: option.value }"
          :aria-label="option.name"
          :aria-pressed="color === option.value"
          @click="color = option.value"
        />
        <label class="ml-2 flex items-center gap-2 text-sm text-muted">
          Other
          <input
            v-model="color"
            type="color"
            class="h-7 w-10 cursor-pointer rounded bg-transparent"
          >
        </label>
      </div>
    </fieldset>

    <fieldset class="space-y-2">
      <legend class="mb-1 text-sm font-medium">
        Rules
      </legend>
      <p class="text-sm text-muted">
        A transaction gets this tag if any of the rules matches. Plain text ignores case and spaces.
      </p>
      <div
        v-for="(rule, index) in rules"
        :key="index"
        class="flex flex-wrap items-center gap-2"
      >
        <USelect
          v-model="rule.field"
          :items="fieldItems"
          aria-label="Field"
          class="w-56"
        />
        <UInput
          v-model="rule.pattern"
          :placeholder="rule.isRegex ? 'regular expression' : 'contains …'"
          :maxlength="MAX_TAG_PATTERN"
          aria-label="Text to search for"
          required
          class="min-w-40 grow"
          :class="rule.isRegex ? 'font-mono' : ''"
        />
        <UCheckbox
          v-model="rule.isRegex"
          label="Regex"
        />
        <UButton
          icon="i-lucide-x"
          color="neutral"
          variant="ghost"
          aria-label="Remove rule"
          :disabled="rules.length === 1"
          @click="rules.splice(index, 1)"
        />
      </div>
      <UButton
        v-if="rules.length < MAX_TAG_RULES"
        icon="i-lucide-plus"
        color="neutral"
        variant="ghost"
        label="Add rule"
        @click="rules.push(newRule())"
      />
    </fieldset>

    <ErrorAlert
      v-if="previewError"
      :message="previewError"
    />
    <section v-else-if="preview">
      <h3
        class="text-sm font-medium"
        aria-live="polite"
      >
        <template v-if="isFiltered">
          {{ formatCount(preview.count, 'matching transaction') }}
          <span
            v-if="preview.count > preview.transactions.length"
            class="font-normal text-muted"
          >(showing the latest {{ preview.transactions.length }})</span>
        </template>
        <template v-else>
          Latest transactions
        </template>
      </h3>
      <TagPreviewList
        class="mt-1"
        :transactions="preview.transactions"
        :currency="currency"
      />
    </section>

    <!-- Stays visible at the bottom of the dialog, whose padding it covers. -->
    <div class="sticky -bottom-4 -mx-4 -mb-4 space-y-3 border-t border-default bg-default p-4 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6">
      <ErrorAlert
        v-if="saveError"
        :message="saveError"
      />
      <UButton
        type="submit"
        icon="i-lucide-check"
        :label="tag ? 'Save' : 'Create tag'"
        :loading="saving"
      />
    </div>
  </form>
</template>
