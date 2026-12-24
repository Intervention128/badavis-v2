import { createError, defineHandler } from 'nuxt/server'
import { MAX_ACCOUNT_NAME } from '../../../shared/import'
import { asPreview, createAccountFromStatement } from '../../import/store'
import { useUserTx } from '../../utils/db'
import { readImportForm } from '../../utils/upload'

// Creates a bank account from a first import file, or previews doing so.
export default defineHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { source, statement, name, preview } = await readImportForm(event)
  if (!preview && !name) throw createError({ status: 400, message: 'Please enter a name for the bank account' })
  if (name.length > MAX_ACCOUNT_NAME) {
    throw createError({ status: 400, message: `The name is too long (at most ${MAX_ACCOUNT_NAME} characters)` })
  }

  const input = { userId: user.id, source, statement, name }
  return useUserTx(event, tx =>
    preview
      ? asPreview(tx, inner => createAccountFromStatement(inner, input))
      : createAccountFromStatement(tx, input),
  )
})
