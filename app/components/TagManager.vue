<script setup lang="ts">
import { TAG_FIELDS, type Tag, type TagOverview } from '#shared/tags'

// Content of the tags drawer: all tags of a bank account, in the order of the hierarchy.
const props = defineProps<{ accountId: string, currency: string, transactionCount: number }>()
const emit = defineEmits<{ changed: [] }>()
/** While a change is being saved, the drawer must stay open: the page would not learn about it. */
const busy = defineModel<boolean>('busy', { default: false })

const url = `/api/accounts/${props.accountId}/tags`
const { data, error, refresh } = useApi<TagOverview>(url, { server: false })
const toast = useToast()

const formOpen = ref(false)
const editing = ref<Tag>()
const deleteOpen = ref(false)
const deleting = ref<Tag>()

function openForm(tag?: Tag) {
  editing.value = tag
  formOpen.value = true
}

async function saved() {
  formOpen.value = false
  // First of all the page, so that its numbers are up to date in any case.
  emit('changed')
  await refresh()
}

/** Runs a change on the server, then shows the server's state again, whether it worked or not. */
async function change(fn: () => Promise<unknown>) {
  busy.value = true
  try {
    await fn()
  }
  catch (e) {
    toast.add({ title: serverMessage(e), color: 'error' })
  }
  emit('changed')
  await refresh()
  busy.value = false
}

function move(index: number, by: -1 | 1) {
  const ids = data.value!.tags.map(tag => tag.id)
  const [id] = ids.splice(index, 1)
  ids.splice(index + by, 0, id!)
  return change(() => api(`${url}/order`, { method: 'PUT', body: { ids } }))
}

function askDelete(tag: Tag) {
  deleting.value = tag
  deleteOpen.value = true
}

async function confirmDelete() {
  await change(() => api(`${url}/${deleting.value!.id}`, { method: 'DELETE' }))
  deleteOpen.value = false
}
</script>

<template>
  <div class="space-y-4">
    <ErrorAlert
      v-if="error"
      :message="serverMessage(error)"
    />

    <p
      v-else-if="!data"
      class="text-sm text-muted"
    >
      Loading …
    </p>
    <template v-else>
      <div class="flex items-center justify-between gap-4">
        <p class="text-sm text-muted">
          {{ data.untaggedCount }} of {{ transactionCount }} transactions have no tag.
        </p>
        <UButton
          icon="i-lucide-plus"
          label="New tag"
          class="shrink-0"
          @click="openForm()"
        />
      </div>

      <UEmpty
        v-if="data.tags.length === 0"
        icon="i-lucide-tags"
        title="No tags yet"
        description="Tags group transactions, e.g. groceries or rent."
      />
      <template v-else>
        <ol class="divide-y divide-default">
          <li
            v-for="(tag, index) in data.tags"
            :key="tag.id"
            class="py-3"
          >
            <div class="flex items-center gap-3">
              <span
                class="size-3 shrink-0 rounded-full"
                :style="{ backgroundColor: tag.color }"
              />
              <span class="min-w-0 grow truncate font-medium">{{ tag.name }}</span>
              <span class="flex shrink-0">
                <UButton
                  icon="i-lucide-arrow-up"
                  color="neutral"
                  variant="ghost"
                  :aria-label="`Move ${tag.name} up`"
                  :disabled="busy || index === 0"
                  @click="move(index, -1)"
                />
                <UButton
                  icon="i-lucide-arrow-down"
                  color="neutral"
                  variant="ghost"
                  :aria-label="`Move ${tag.name} down`"
                  :disabled="busy || index === data.tags.length - 1"
                  @click="move(index, 1)"
                />
                <UButton
                  icon="i-lucide-pencil"
                  color="neutral"
                  variant="ghost"
                  :aria-label="`Edit ${tag.name}`"
                  @click="openForm(tag)"
                />
                <UButton
                  icon="i-lucide-trash-2"
                  color="error"
                  variant="ghost"
                  :aria-label="`Delete ${tag.name}`"
                  @click="askDelete(tag)"
                />
              </span>
            </div>
            <div class="space-y-1 pl-6 text-sm">
              <p class="text-muted">
                {{ formatCount(tag.transactionCount, 'transaction') }}
              </p>
              <ul class="space-y-0.5">
                <li
                  v-for="(rule, ruleIndex) in tag.rules"
                  :key="ruleIndex"
                  class="break-words"
                >
                  <span class="text-muted">{{ TAG_FIELDS[rule.field] }} {{ rule.isRegex ? 'matches' : 'contains' }}</span>
                  {{ ' ' }}
                  <span :class="rule.isRegex ? 'font-mono' : ''">{{ rule.pattern }}</span>
                </li>
              </ul>
            </div>
          </li>
        </ol>
        <p class="text-sm text-muted">
          If a transaction has several tags, the topmost one is the most important.
        </p>
      </template>

      <UModal
        v-model:open="formOpen"
        :title="editing ? 'Edit tag' : 'New tag'"
        :dismissible="false"
        :close="!busy"
        :ui="{ content: 'max-w-2xl' }"
      >
        <template #body>
          <TagForm
            v-model:saving="busy"
            :account-id="accountId"
            :currency="currency"
            :tag="editing"
            @saved="saved"
          />
        </template>
      </UModal>

      <UModal
        v-model:open="deleteOpen"
        :title="`Delete “${deleting?.name}”?`"
        description="The transactions themselves stay."
      >
        <template #footer>
          <UButton
            color="error"
            label="Delete tag"
            :loading="busy"
            @click="confirmDelete"
          />
          <UButton
            color="neutral"
            variant="ghost"
            label="Cancel"
            @click="deleteOpen = false"
          />
        </template>
      </UModal>
    </template>
  </div>
</template>
