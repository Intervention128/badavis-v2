import { useRuntimeConfig, type RequestEvent } from 'nuxt/server'
import { createDb, withUser, type Db, type Tx } from '../db/rls'
import { withUserErrors } from './errors'

let db: Db | undefined

/**
 * The shared database client (app role, RLS applies). Prefer useUserTx() in API routes:
 * without a current user, RLS hides every row anyway.
 */
export function useDb(): Db {
  if (!db) {
    const { databaseUrl } = useRuntimeConfig()
    if (!databaseUrl) throw new Error('NUXT_DATABASE_URL is not set')
    db = createDb(databaseUrl)
  }
  return db
}

/**
 * Runs `fn` in one transaction as the signed-in user. Requests that change nothing are `readOnly`,
 * which GET always is. Answers 401 if
 * nobody is signed in, and passes the message of a UserError on to the user.
 */
export async function useUserTx<T>(event: RequestEvent, fn: (tx: Tx) => Promise<T>, { readOnly = event.req.method === 'GET' } = {}): Promise<T> {
  const { user } = await requireUserSession(event)
  return withUserErrors(() => withUser(useDb(), user.id, fn, { readOnly }))
}
