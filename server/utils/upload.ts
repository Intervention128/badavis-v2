import { createError, type RequestEvent } from 'nuxt/server'
import { readStatementFile } from '../import/translators'
import { checkSize } from './body'
import { withUserErrors } from './errors'

/** Years of transactions fit into this easily. */
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

/**
 * Reads an import form: `file`, optional `name`, and `preview` ("true" = change nothing).
 * The file is only held in memory and never stored.
 */
export async function readImportForm(event: RequestEvent) {
  checkSize(event, MAX_UPLOAD_BYTES)

  const form = await event.req.formData().catch(() => {
    throw createError({ status: 400, message: 'Expected a form with a file' })
  })
  const file = form.get('file')
  if (!(file instanceof File)) throw createError({ status: 400, message: 'No file was uploaded' })
  const name = form.get('name')

  const bytes = new Uint8Array(await file.arrayBuffer())
  return {
    ...await withUserErrors(() => readStatementFile(bytes)),
    name: typeof name === 'string' ? name.replaceAll('\0', '').trim() : '',
    preview: form.get('preview') === 'true',
  }
}
