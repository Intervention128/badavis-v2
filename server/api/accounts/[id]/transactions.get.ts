import { defineHandler, getQuery } from 'nuxt/server'
import { requireAccount } from '../../../db/accounts'
import { listTransactions, parseFilter } from '../../../transactions/list'
import { useUserTx } from '../../../utils/db'
import { requireAccountId } from '../../../utils/params'

// Transactions, newest first, 50 at a time. All parameters are optional, see parseFilter().
export default defineHandler((event) => {
  const accountId = requireAccountId(event)
  return useUserTx(event, async (tx) => {
    await requireAccount(tx, accountId)
    return listTransactions(tx, accountId, parseFilter(getQuery(event)))
  })
})
