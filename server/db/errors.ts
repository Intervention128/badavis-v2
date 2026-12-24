import { DrizzleQueryError } from 'drizzle-orm'
import postgres from 'postgres'

/** The PostgreSQL error code; Drizzle wraps the original error. */
export function databaseErrorCode(error: unknown): string | undefined {
  const original = error instanceof Error && error.cause ? error.cause : error
  return (original as { code?: string } | undefined)?.code
}

/**
 * Unexpected errors end up in the server log. Those of Drizzle and PostgreSQL contain the values
 * of the query, i.e. bank data, so only what does not is kept: the code, the message and the SQL.
 */
export function withoutValues(error: unknown): unknown {
  if (!(error instanceof DrizzleQueryError) && !(error instanceof postgres.PostgresError)) return error
  const { message } = (error.cause ?? error) as Error
  const code = databaseErrorCode(error)
  // Class 22 ("data exception") quotes the value in its message.
  const reason = code?.startsWith('22') ? 'invalid value' : message
  const query = error instanceof DrizzleQueryError ? `\nQuery: ${error.query}` : ''
  return new Error(`Database error ${code ?? ''}: ${reason}${query}`, { cause: { code, message: reason } })
}
