import { defineHandler } from 'nuxt/server'
import { asPreview, importStatement } from '../../../import/store'
import { useUserTx } from '../../../utils/db'
import { requireAccountId } from '../../../utils/params'
import { readImportForm } from '../../../utils/upload'

// Imports a file into an existing bank account, or previews doing so.
export default defineHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const accountId = requireAccountId(event)
  const { source, statement, preview } = await readImportForm(event)

  const input = { userId: user.id, accountId, source, statement }
  return useUserTx(event, tx =>
    preview ? asPreview(tx, inner => importStatement(inner, input)) : importStatement(tx, input),
  )
})
