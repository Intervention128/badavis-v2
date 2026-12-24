import { count, desc, eq } from 'drizzle-orm'
import { defineHandler } from 'nuxt/server'
import { requireAccount } from '../../../db/accounts'
import { imports, transactions } from '../../../db/schema'
import { NEWEST_FIRST, SUMMARY_COLUMNS } from '../../../db/transactions'
import { tagsOfTransactions } from '../../../tags/store'
import { useUserTx } from '../../../utils/db'
import { requireAccountId } from '../../../utils/params'

const LATEST = 50

// One bank account with its imports and latest transactions.
export default defineHandler((event) => {
  const id = requireAccountId(event)
  return useUserTx(event, async (tx) => {
    const { name, iban, currency } = await requireAccount(tx, id)

    const importRows = await tx
      .select({
        id: imports.id,
        from: imports.periodFrom,
        to: imports.periodTo,
        openingBalance: imports.openingBalance,
        closingBalance: imports.closingBalance,
      })
      .from(imports).where(eq(imports.accountId, id)).orderBy(desc(imports.periodTo), desc(imports.createdAt))

    const [total] = await tx.select({ count: count() }).from(transactions).where(eq(transactions.accountId, id))
    const latest = await tx
      .select(SUMMARY_COLUMNS)
      .from(transactions).where(eq(transactions.accountId, id))
      .orderBy(...NEWEST_FIRST).limit(LATEST)

    const tags = await tagsOfTransactions(tx, latest.map(t => t.id))

    return {
      account: { id, name, iban, currency },
      imports: importRows,
      transactionCount: total?.count ?? 0,
      latestTransactions: latest.map(t => ({ ...t, tags: tags.get(t.id) ?? [] })),
    }
  })
})
