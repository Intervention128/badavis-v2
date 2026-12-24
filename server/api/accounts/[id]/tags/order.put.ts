import { defineHandler } from 'nuxt/server'
import { reorderTags } from '../../../../tags/store'
import { readJson } from '../../../../utils/body'
import { useUserTx } from '../../../../utils/db'
import { requireAccountId } from '../../../../utils/params'

// Sets the hierarchy: { ids: [...] }, most important tag first.
export default defineHandler(async (event) => {
  const accountId = requireAccountId(event)
  const body = await readJson(event) as { ids?: unknown } | undefined
  await useUserTx(event, tx => reorderTags(tx, accountId, body?.ids))
  return { ok: true }
})
