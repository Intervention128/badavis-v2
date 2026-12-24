import { defineHandler } from 'nuxt/server'
import { parseTag, updateTag } from '../../../../tags/store'
import { readJson } from '../../../../utils/body'
import { useUserTx } from '../../../../utils/db'
import { requireAccountId, requireTagId } from '../../../../utils/params'

// Changes a tag and applies it again to all transactions.
export default defineHandler(async (event) => {
  const accountId = requireAccountId(event)
  const tagId = requireTagId(event)
  const body = await readJson(event)
  await useUserTx(event, tx => updateTag(tx, accountId, tagId, parseTag(body)))
  return { id: tagId }
})
