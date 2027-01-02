// Decides which transactions get which tag (ADR-006). Runs inside PostgreSQL rather than in
// JavaScript: a badly written regular expression would block the whole app there, while the
// database stops it after a time limit.
import { and, count, eq, sql, type SQL } from 'drizzle-orm'
import type { TagField, TagPreview, TagRule } from '../../shared/tags'
import { databaseErrorCode } from '../db/errors'
import type { Tx } from '../db/rls'
import { tagRules, transactions, transactionTags } from '../db/schema'
import { NEWEST_FIRST, SUMMARY_COLUMNS } from '../db/transactions'
import { UserError } from '../errors'

const PREVIEW_SIZE = 10
/** While somebody is typing a rule */
const PREVIEW_TIME_LIMIT = '3s'
/** For a large import with many tags, on a slow computer */
const SAVE_TIME_LIMIT = '30s'

const COLUMNS = {
  counterparty: transactions.counterparty,
  purpose: transactions.purpose,
  counterparty_iban: transactions.counterpartyIban,
}
type Column = keyof typeof COLUMNS

/** The columns a rule looks at: one of them has to match. TypeScript complains if a field is missing. */
const FIELD_COLUMNS: Record<TagField, Column[]> = {
  counterparty: ['counterparty'],
  purpose: ['purpose'],
  purpose_or_counterparty: ['purpose', 'counterparty'],
  counterparty_iban: ['counterparty_iban'],
}

/** Plain text ignores case and spaces: banks break words in the middle ("Blu menhaus"). */
const normalized = (text: SQL) => sql`lower(regexp_replace(${text}, '\\s', '', 'g'))`

/** SQL condition: a transaction contains a text, exactly as a rule that is not a regular expression finds it. */
export const containsPlain = (field: TagField, text: string) => anyOf(field, column =>
  sql`position(${normalized(sql`${text}::text`)} in ${normalized(sql`${COLUMNS[column]}`)}) > 0`)

const anyOf = (field: TagField, condition: (column: Column) => SQL) =>
  sql`(${sql.join(FIELD_COLUMNS[field].map(condition), sql` or `)})`

/** SQL condition: a rule `r` matches. `plainValueOf` and `plainPattern` are normalized. */
function ruleMatches(valueOf: (column: Column) => SQL, plainValueOf: (column: Column) => SQL, plainPattern: SQL): SQL {
  const cases = (Object.keys(FIELD_COLUMNS) as TagField[]).map(field =>
    sql`when ${sql.raw(`'${field}'`)} then ${anyOf(field, column =>
      sql`case when r.is_regex then ${valueOf(column)} ~* r.pattern else position(${plainPattern} in ${plainValueOf(column)}) > 0 end`)}`)
  return sql`(case r.field ${sql.join(cases, sql` `)} end)`
}

/** Matches one tag against all transactions of the account, replacing its earlier matches. */
export async function applyTag(tx: Tx, accountId: string, tagId: string): Promise<void> {
  await tx.delete(transactionTags).where(and(eq(transactionTags.accountId, accountId), eq(transactionTags.tagId, tagId)))
  await insertMatches(tx, accountId, { tagId })
}

/** Matches all tags of the account against the transactions of a new import. */
export async function applyTagsToImport(tx: Tx, accountId: string, importId: string): Promise<void> {
  await insertMatches(tx, accountId, { importId })
}

async function insertMatches(tx: Tx, accountId: string, only: { tagId?: string, importId?: string }): Promise<void> {
  // Every rule meets every transaction, so the texts are normalized once beforehand.
  const plainColumns = Object.entries(COLUMNS).map(([name, column]) =>
    sql`${column} as ${sql.identifier(name)}, ${normalized(sql`${column}`)} as ${sql.identifier(`${name}_plain`)}`)
  const matches = ruleMatches(
    column => sql`t.${sql.identifier(column)}`,
    column => sql`t.${sql.identifier(`${column}_plain`)}`,
    sql`r.plain_pattern`,
  )
  await withRegexErrors(tx, SAVE_TIME_LIMIT, () => tx.execute(sql`
    with t as materialized (
      select ${transactions.id} as id, ${sql.join(plainColumns, sql`, `)} from ${transactions}
      where ${and(eq(transactions.accountId, accountId), only.importId ? eq(transactions.importId, only.importId) : undefined)}
    ), r as materialized (
      select tag_id, field, pattern, is_regex, ${normalized(sql`pattern`)} as plain_pattern from ${tagRules}
      where ${and(eq(tagRules.accountId, accountId), only.tagId ? eq(tagRules.tagId, only.tagId) : undefined)}
    )
    insert into ${transactionTags} (account_id, transaction_id, tag_id)
    select distinct ${accountId}::uuid, t.id, r.tag_id from t join r on ${matches}`))
}

/** What rules that are not saved yet would match. Without rules: all transactions, to browse them. */
export async function previewRules(tx: Tx, accountId: string, rules: TagRule[]): Promise<TagPreview> {
  await checkRegexes(tx, rules)
  const input = JSON.stringify(rules.map(r => ({ field: r.field, pattern: r.pattern, is_regex: r.isRegex })))
  const valueOf = (column: Column) => sql`${COLUMNS[column]}`
  const matches = rules.length === 0
    ? eq(transactions.accountId, accountId)
    : and(
        eq(transactions.accountId, accountId),
        sql`exists (
      select 1 from jsonb_to_recordset(${input}::text::jsonb) as r(field text, pattern text, is_regex boolean)
      where ${ruleMatches(valueOf, column => normalized(valueOf(column)), normalized(sql`r.pattern`))}
    )`,
      )
  return withRegexErrors(tx, PREVIEW_TIME_LIMIT, async () => {
    const [total] = await tx.select({ count: count() }).from(transactions).where(matches)
    const newest = await tx
      .select({ ...SUMMARY_COLUMNS, counterpartyIban: transactions.counterpartyIban })
      .from(transactions).where(matches)
      .orderBy(...NEWEST_FIRST).limit(PREVIEW_SIZE)
    return { count: total?.count ?? 0, transactions: newest }
  })
}

/** Finds invalid expressions even if there is no transaction to try them on. */
export async function checkRegexes(tx: Tx, rules: TagRule[]): Promise<void> {
  for (const { pattern } of rules.filter(r => r.isRegex)) {
    await withRegexErrors(tx, PREVIEW_TIME_LIMIT, () => tx.execute(sql`select '' ~* ${pattern}::text`))
  }
}

/** Runs `fn` with a time limit per query and explains errors caused by regular expressions. */
async function withRegexErrors<T>(tx: Tx, timeLimit: string, fn: () => Promise<T>): Promise<T> {
  await tx.execute(sql`select set_config('statement_timeout', ${timeLimit}, true)`)
  try {
    const result = await fn()
    await tx.execute(sql`select set_config('statement_timeout', '0', true)`)
    return result
  }
  catch (error) {
    // The transaction is unusable after an error, so there is no limit to reset.
    const code = databaseErrorCode(error)
    if (code === '2201B') throw new UserError('This regular expression is not valid.')
    if (code === '57014') throw new UserError('Matching the tags takes too long. Please simplify the regular expressions.')
    throw error
  }
}
