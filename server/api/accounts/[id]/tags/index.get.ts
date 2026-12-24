import { defineHandler } from 'nuxt/server'
import { requireAccount } from '../../../../db/accounts'
import { listTags } from '../../../../tags/store'
import { useUserTx } from '../../../../utils/db'
import { requireAccountId } from '../../../../utils/params'

// All tags of a bank account with their rules, in the order of the hierarchy.
export default defineHandler((event) => {
  const accountId = requireAccountId(event)
  return useUserTx(event, async (tx) => {
    await requireAccount(tx, accountId)
    return listTags(tx, accountId)
  })
})
