// Stores statements: finds duplicates, cross-checks balances with earlier imports and reports
// gaps (ADR-003, ADR-004). Knows nothing about CSV or any bank.
import { and, between, eq, sql } from 'drizzle-orm'
import { centsToDecimal } from '../../shared/money'
import type { ImportResult } from '../../shared/import'
import { requireAccount } from '../db/accounts'
import type { Tx } from '../db/rls'
import { bankAccounts, imports, transactions } from '../db/schema'
import { applyTagsToImport } from '../tags/matching'
import { addDays, byStart, checkJunctions, coverage, findQuietPeriods, readDailySums, sumBetween, type CoveredPeriod, type DailySums, type KnownPeriod } from '../coverage'
import { checkStatement, ImportError, type Statement, type StatementTransaction } from './statement'

/** Rows per INSERT; PostgreSQL allows at most 65535 parameters per statement. */
const INSERT_CHUNK = 1000

interface ImportInput {
  userId: string
  source: string
  statement: Statement
}

class PreviewDone extends Error {}

/** Runs `fn` for real, but undoes everything it did. A preview can thus never differ from the import. */
export async function asPreview<T>(tx: Tx, fn: (tx: Tx) => Promise<T>): Promise<T> {
  let result: { value: T } | undefined
  try {
    await tx.transaction(async (savepoint) => {
      result = { value: await fn(savepoint) }
      throw new PreviewDone()
    })
  }
  catch (error) {
    if (!(error instanceof PreviewDone)) throw error
  }
  return result!.value
}

/** Creates a bank account from its first statement. */
export async function createAccountFromStatement(tx: Tx, input: ImportInput & { name: string }): Promise<ImportResult> {
  const { iban, currency } = input.statement

  // Two simultaneous requests (a double click) must not create the account twice.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${input.userId} ${iban}`}, 0))`)
  const [existing] = await tx.select({ name: bankAccounts.name }).from(bankAccounts).where(eq(bankAccounts.iban, iban))
  if (existing) {
    throw new ImportError(`You already have this bank account: "${existing.name}". Open it to import more data.`)
  }

  const [created] = await tx.execute<{ id: string }>(
    sql`select app_create_bank_account(${input.name}, ${iban}, ${currency}) as id`,
  )
  if (!created) throw new Error('app_create_bank_account returned no id')
  return importStatement(tx, { ...input, accountId: created.id })
}

/** Adds a statement to an existing bank account. Must run in a transaction: all or nothing. */
export async function importStatement(tx: Tx, input: ImportInput & { accountId: string }): Promise<ImportResult> {
  const { accountId, userId, source, statement } = input
  const { from, to, openingBalance, closingBalance } = statement
  checkStatement(statement)

  // The row lock makes simultaneous imports into one account wait for each other.
  const account = await requireAccount(tx, accountId, { lock: true })
  if (account.iban !== statement.iban) {
    throw new ImportError(`This file belongs to another bank account (${statement.iban}).`)
  }
  if (account.currency !== statement.currency) {
    throw new ImportError(`This file is in ${statement.currency}, but the bank account is in ${account.currency}.`)
  }

  const earlier = await tx.select().from(imports).where(eq(imports.accountId, accountId)).orderBy(imports.createdAt)
  const stored = await tx.select().from(transactions)
    .where(and(eq(transactions.accountId, accountId), between(transactions.bookingDate, from, to)))

  const { added, unmatched } = compareTransactions(stored, statement.transactions)

  // Stored transactions the file does not know. Harmless only if the file was exported during its
  // last day and that day's later transactions came with another import.
  const exportedMidDay = unmatched.every(t => t.bookingDate === to) && added.every(t => t.bookingDate !== to)
  if (unmatched.length > 0 && !exportedMidDay) {
    const [first] = unmatched
    throw new ImportError(
      `This file contradicts earlier imports: ${unmatched.length} stored transaction(s) from its period are not in it, `
      + `for example ${centsToDecimal(first!.amount)} on ${first!.bookingDate} (${first!.counterparty || first!.type}). `
      + 'The bank may have changed their text. Nothing was imported.',
    )
  }

  // Importing the same statement again leaves no second record.
  const isRepeated = added.length === 0 && earlier.some(i =>
    i.periodFrom === from && i.periodTo === to && i.openingBalance === openingBalance && i.closingBalance === closingBalance)
  if (!isRepeated) {
    await storeImport(tx, {
      accountId, importedBy: userId, source, periodFrom: from, periodTo: to, openingBalance, closingBalance,
    }, added)
  }

  // From here on, only what the database really contains counts.
  const daily = await readDailySums(tx, accountId)

  const unmatchedSum = unmatched.reduce((sum, t) => sum + t.amount, 0)
  if (openingBalance + sumBetween(daily, from, to) !== closingBalance + unmatchedSum) {
    throw new ImportError('The stored transactions do not add up to the balance of this file. Nothing was imported.')
  }

  const known = [...earlier.map(i => ({ from: i.periodFrom, to: i.periodTo, openingBalance: i.openingBalance })), { from, to, openingBalance }]
  checkOverlappingBalances(known, daily)

  const changedDays = [...new Set(added.map(t => t.bookingDate))]
    .filter(day => earlier.some(i => i.periodFrom <= day && day < i.periodTo))
  const { warnings, hints } = collectNotices(statement, coverage(known, daily), changedDays)

  return {
    accountId,
    iban: statement.iban,
    currency: statement.currency,
    from,
    to,
    openingBalance,
    closingBalance,
    newTransactions: added.length,
    knownTransactions: statement.transactions.length - added.length,
    warnings,
    hints,
  }
}

async function storeImport(tx: Tx, record: typeof imports.$inferInsert, added: StatementTransaction[]): Promise<void> {
  const { accountId } = record
  const [created] = await tx.insert(imports).values(record).returning({ id: imports.id })
  const importId = created!.id
  for (let i = 0; i < added.length; i += INSERT_CHUNK) {
    await tx.insert(transactions).values(added.slice(i, i + INSERT_CHUNK).map(t => ({ ...t, accountId, importId })))
  }
  await applyTagsToImport(tx, accountId, importId)
}

/** What the user should know, although the import is fine. */
function collectNotices({ from, to, transactions }: Statement, covered: CoveredPeriod[], changedDays: string[]) {
  const { warnings, hints } = checkJunctions(covered, { from, to })
  hints.push(...findQuietPeriods(from, to, transactions.map(t => t.bookingDate)).map(q => q.text))
  if (changedDays.length > 0) {
    warnings.unshift(`The bank added transactions to days that were already imported: ${changedDays.join(', ')}. Please check them.`)
  }
  return { warnings, hints }
}

/**
 * Compares by the whole row and by count (ADR-003): if the file has two identical rows and one is
 * stored, one is new. Two equal purchases on one day are both real.
 */
function compareTransactions<S extends StatementTransaction>(stored: S[], incoming: StatementTransaction[]) {
  const remaining = new Map<string, S[]>()
  for (const t of stored) {
    const key = rowKey(t)
    const same = remaining.get(key)
    if (same) same.push(t)
    else remaining.set(key, [t])
  }
  const added = incoming.filter(t => !remaining.get(rowKey(t))?.pop())
  return { added, unmatched: [...remaining.values()].flat() }
}

function rowKey(t: StatementTransaction): string {
  return JSON.stringify([
    t.bookingDate, t.valueDate, t.amount, t.type, t.counterparty, t.counterpartyIban, t.bic, t.purpose,
    t.customerReference, t.mandateReference, t.creditorId,
    // jsonb does not keep the order of keys
    Object.entries(t.extra).sort(([a], [b]) => a < b ? -1 : 1),
  ])
}

/**
 * Where periods overlap, getting from one opening balance to the next must work out exactly. This
 * looks at all imports, not only the new one: transactions added to old days change what lies
 * between two earlier imports as well.
 */
function checkOverlappingBalances(known: KnownPeriod[], daily: DailySums) {
  const sorted = [...known].sort(byStart)
  let coveredTo = ''
  for (const [i, period] of sorted.entries()) {
    const previous = sorted[i - 1]
    if (previous && period.from <= coveredTo) {
      const expected = previous.openingBalance + sumBetween(daily, previous.from, addDays(period.from, -1))
      if (expected !== period.openingBalance) {
        throw new ImportError(
          `The balance on ${period.from} contradicts an earlier import: the bank states ${centsToDecimal(period.openingBalance)}, `
          + `but the transactions since ${previous.from} lead to ${centsToDecimal(expected)}. Nothing was imported.`,
        )
      }
    }
    if (period.to > coveredTo) coveredTo = period.to
  }
}
