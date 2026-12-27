import { count, desc, eq } from 'drizzle-orm'
import { defineHandler } from 'nuxt/server'
import type { AccountDetails } from '../../../../shared/account'
import { requireAccount } from '../../../db/accounts'
import { imports, transactions } from '../../../db/schema'
import { useUserTx } from '../../../utils/db'
import { requireAccountId } from '../../../utils/params'

// One bank account with its imports.
export default defineHandler((event) => {
  const id = requireAccountId(event)
  return useUserTx(event, async (tx): Promise<AccountDetails> => {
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

    return {
      account: { id, name, iban, currency },
      imports: importRows,
      transactionCount: total?.count ?? 0,
    }
  })
})
