// The only way API code should touch the database: one transaction per request,
// with the current user set for the RLS policies (ADR-002).
// Kept free of Nuxt auto-imports so tests can use it directly.
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { withoutValues } from './errors'
import * as schema from './schema'

export function createDb(databaseUrl: string, { maxConnections = 10 } = {}) {
  const client = postgres(databaseUrl, { max: maxConnections })
  return drizzle({ client, schema, casing: 'snake_case' })
}

export type Db = ReturnType<typeof createDb>
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/**
 * Runs `fn` in a transaction where the RLS policies see `userId` as the current user.
 * `set_config(..., true)` is the function form of SET LOCAL: the value disappears when
 * the transaction ends, so it can never leak to the next request using this connection.
 *
 * `readOnly`: all queries see the same state, even if an import finishes in between. Otherwise,
 * numbers from two queries might not fit together (requirement 2.4).
 */
export async function withUser<T>(db: Db, userId: string, fn: (tx: Tx) => Promise<T>, { readOnly = false } = {}): Promise<T> {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`)
      return fn(tx)
    }, readOnly ? { isolationLevel: 'repeatable read', accessMode: 'read only' } : undefined)
  }
  catch (error) {
    throw withoutValues(error)
  }
}

/**
 * Creates the user on first login, or updates name and email. Runs without a user context,
 * through a SECURITY DEFINER function, because RLS would otherwise hide the row.
 * Only call this with claims from a verified OIDC login.
 */
export async function upsertUser(db: Db, claims: { issuer: string, subject: string, displayName?: string, email?: string }): Promise<string> {
  const rows = await db.execute<{ id: string }>(
    sql`select app_upsert_user(${claims.issuer}, ${claims.subject}, ${claims.displayName ?? null}, ${claims.email ?? null}) as id`,
  ).catch((error) => {
    throw withoutValues(error)
  })
  const id = rows[0]?.id
  if (!id) throw new Error('app_upsert_user returned no id')
  return id
}
