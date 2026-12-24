import { defineHandler } from 'nuxt/server'
import { requireAccount } from '../../../../db/accounts'
import { previewRules } from '../../../../tags/matching'
import { parseRules } from '../../../../tags/store'
import { readJson } from '../../../../utils/body'
import { useUserTx } from '../../../../utils/db'
import { requireAccountId } from '../../../../utils/params'

// Shows which transactions a tag would match, without saving anything: { rules: [...] }.
// An empty list shows the latest transactions.
export default defineHandler(async (event) => {
  const accountId = requireAccountId(event)
  const body = await readJson(event) as { rules?: unknown } | undefined
  const rules = body?.rules
  const isEmpty = Array.isArray(rules) && rules.length === 0
  return useUserTx(event, async (tx) => {
    await requireAccount(tx, accountId)
    return previewRules(tx, accountId, isEmpty ? [] : parseRules(rules))
  })
})
