import { defineHandler } from 'nuxt/server'
import { requireAccount } from '../../../db/accounts'
import { readGraphData } from '../../../graphs/months'
import { useUserTx } from '../../../utils/db'
import { requireAccountId } from '../../../utils/params'

// Data for the graphs: all months with their balances and sums per tag.
export default defineHandler((event) => {
  const accountId = requireAccountId(event)
  return useUserTx(event, async (tx) => {
    await requireAccount(tx, accountId)
    return readGraphData(tx, accountId)
  })
})
