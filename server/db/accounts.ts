import { eq } from 'drizzle-orm'
import { UserError } from '../errors'
import type { Tx } from './rls'
import { bankAccounts } from './schema'

/**
 * The bank account, if the user may see it (RLS decides). Otherwise there is only one answer, 404,
 * which does not reveal whether it exists.
 * `lock` makes imports and tag changes of one account wait for each other: otherwise, a
 * transaction imported at the same moment could miss a new tag.
 */
export async function requireAccount(tx: Tx, id: string, { lock = false } = {}) {
  const query = tx.select().from(bankAccounts).where(eq(bankAccounts.id, id))
  const [account] = await (lock ? query.for('update') : query)
  if (!account) throw new UserError('This bank account does not exist.', 404)
  return account
}
