import { createError, defineHandler } from 'nuxt/server'
import { bankAccounts, users } from '../db/schema'
import { useUserTx } from '../utils/db'

// The signed-in user and their bank accounts. No WHERE clauses: RLS decides what is visible.
export default defineHandler(event => useUserTx(event, async (tx) => {
  const [user] = await tx.select({ displayName: users.displayName }).from(users)
  if (!user) throw createError({ status: 401, message: 'Unknown user' })

  const accounts = await tx.select({ id: bankAccounts.id, name: bankAccounts.name }).from(bankAccounts).orderBy(bankAccounts.name, bankAccounts.id)

  return { user, accounts }
}))
