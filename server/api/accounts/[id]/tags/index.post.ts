import { defineHandler } from 'nuxt/server'
import { createTag, parseTag } from '../../../../tags/store'
import { readJson } from '../../../../utils/body'
import { useUserTx } from '../../../../utils/db'
import { requireAccountId } from '../../../../utils/params'

// Creates a tag and applies it to all transactions.
export default defineHandler(async (event) => {
  const accountId = requireAccountId(event)
  const body = await readJson(event)
  return useUserTx(event, async tx => ({ id: await createTag(tx, accountId, parseTag(body)) }))
})
