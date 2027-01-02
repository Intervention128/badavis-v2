import { defineHandler, getQuery } from 'nuxt/server'
import { requireAccount } from '../../../db/accounts'
import { parseFilter, sumTransactions } from '../../../transactions/list'
import { useUserTx } from '../../../utils/db'
import { requireAccountId } from '../../../utils/params'

// The transactions that transactions.get.ts lists for the same ?month and ?tag, added up for a graph.
export default defineHandler((event) => {
  const accountId = requireAccountId(event)
  return useUserTx(event, async (tx) => {
    await requireAccount(tx, accountId)
    return sumTransactions(tx, accountId, parseFilter(getQuery(event)))
  })
})
