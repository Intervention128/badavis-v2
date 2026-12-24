<script setup lang="ts">
import { MAX_ACCOUNT_NAME, type ImportResult } from '#shared/import'

// Upload -> preview -> confirm. Without an account id, a new bank account is created.
const props = defineProps<{ accountId?: string }>()
const emit = defineEmits<{ done: [result: ImportResult] }>()
/** While a request runs, the form must stay open: the page would not learn about the result. */
const pending = defineModel<boolean>('pending', { default: false })

const file = ref<File | null>(null)
const name = ref('')
const preview = ref<ImportResult>()
const errorMessage = ref('')

async function send(asPreview: boolean): Promise<ImportResult | undefined> {
  if (!file.value) return
  const body = new FormData()
  body.set('file', file.value)
  body.set('name', name.value)
  body.set('preview', String(asPreview))

  pending.value = true
  errorMessage.value = ''
  try {
    const url = props.accountId ? `/api/accounts/${props.accountId}/imports` : '/api/accounts'
    return await api<ImportResult>(url, { method: 'POST', body })
  }
  catch (error) {
    errorMessage.value = serverMessage(error, 'The upload failed. Please try again.')
  }
  finally {
    pending.value = false
  }
}

async function updatePreview() {
  preview.value = undefined
  errorMessage.value = ''
  // No other file can be picked while this runs.
  if (file.value) preview.value = await send(true)
}
watch(file, updatePreview)

function refuse() {
  errorMessage.value = 'This is not a CSV file. Please choose the CSV export of your bank.'
}

async function confirm() {
  const result = await send(false)
  if (result) emit('done', result)
}
</script>

<template>
  <form
    class="space-y-4"
    @submit.prevent="confirm"
  >
    <UFileUpload
      v-model="file"
      accept=".csv,text/csv"
      icon="i-lucide-file-spreadsheet"
      label="Drop your bank's CSV export here"
      description="Postbank. The file itself is not stored."
      :disabled="pending"
      class="min-h-36 w-full"
      @reject="refuse"
    >
      <!-- The default box only shows an icon for files that are not images. -->
      <template #file-leading="{ file: selected }">
        <div class="flex size-full flex-col items-center justify-center gap-2 rounded-lg bg-elevated p-4 text-sm">
          <UIcon
            name="i-lucide-file-spreadsheet"
            class="size-6 text-muted"
          />
          <span class="max-w-full break-all text-center">{{ (selected as File).name }}</span>
        </div>
      </template>
    </UFileUpload>

    <ErrorAlert
      v-if="errorMessage"
      :message="errorMessage"
    />

    <UButton
      v-if="file && !preview"
      icon="i-lucide-rotate-cw"
      color="neutral"
      variant="subtle"
      :label="pending ? 'Checking the file' : 'Try again'"
      :loading="pending"
      @click="updatePreview"
    />

    <template v-if="preview">
      <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        <dt class="text-muted">
          IBAN
        </dt>
        <dd>{{ preview.iban }}</dd>
        <dt class="text-muted">
          Period
        </dt>
        <dd>{{ formatDate(preview.from) }} – {{ formatDate(preview.to) }}</dd>
        <dt class="text-muted">
          Balance before
        </dt>
        <dd>{{ formatMoney(preview.openingBalance, preview.currency) }}</dd>
        <dt class="text-muted">
          Balance after
        </dt>
        <dd>{{ formatMoney(preview.closingBalance, preview.currency) }}</dd>
        <dt class="text-muted">
          Transactions
        </dt>
        <dd>{{ preview.newTransactions }} new, {{ preview.knownTransactions }} already imported</dd>
      </dl>

      <NoticeList
        :warnings="preview.warnings"
        :hints="preview.hints"
        warning-title="Please check before importing"
      />

      <UFormField
        v-if="!accountId"
        label="Name of the bank account"
        required
      >
        <UInput
          v-model="name"
          placeholder="e.g. Main account"
          :maxlength="MAX_ACCOUNT_NAME"
          required
          class="w-full"
        />
      </UFormField>

      <UButton
        type="submit"
        icon="i-lucide-import"
        :label="accountId ? 'Import' : 'Create account and import'"
        :loading="pending"
      />
    </template>
  </form>
</template>
