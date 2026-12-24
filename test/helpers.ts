// Shared by all tests that use the database: the separate test database (see global-setup.ts),
// accessed as the restricted app role, exactly like the app does it.
import { afterAll } from 'vitest'
import { createDb, upsertUser, withUser, type Tx } from '../server/db/rls'
import { createAccountFromStatement, importStatement } from '../server/import/store'
import { readStatementFile } from '../server/import/translators'
import { postbankFile, toBytes, type FileOptions } from './postbank-file'

export const app = createDb(process.env.TEST_DATABASE_URL!)
afterAll(() => app.$client.end())

/** Test files run at the same time in one database, so `subject` must be unique among them. */
export const createUser = (subject: string) => upsertUser(app, { issuer: 'https://test.invalid', subject })

/** Runs `fn` as this user, in one transaction. */
export const as = <T>(userId: string, fn: (tx: Tx) => Promise<T>) => withUser(app, userId, fn)

/** Reads an invented bank file; the result can be passed on to the import. */
export const parse = (options: FileOptions) => readStatementFile(toBytes(postbankFile(options)))

export const createAccount = (userId: string, options: FileOptions, name = 'Test') =>
  as(userId, tx => createAccountFromStatement(tx, { userId, name, ...parse(options) }))

export const addImport = (userId: string, accountId: string, options: FileOptions) =>
  as(userId, tx => importStatement(tx, { userId, accountId, ...parse(options) }))

// What the database must answer. Checking for the exact reason keeps a test from passing just
// because the statement was wrong in some other way.
/** Refused by row-level security, or for lack of a privilege */
export const DENIED = { cause: { code: '42501' } }
/** Refused because the row it points to does not exist in that account */
export const NO_SUCH_REFERENCE = { cause: { code: '23503' } }
