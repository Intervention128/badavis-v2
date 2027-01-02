// The transactions of a bank account, filtered: page by page, or added up for a graph.
import { and, count, eq, exists, inArray, notExists, or, sql, type SQL } from 'drizzle-orm'
import type { TransactionSums } from '../../shared/graphs'
import { UNTAGGED, type TransactionPage } from '../../shared/transactions'
import type { Tx } from '../db/rls'
import { transactions, transactionTags } from '../db/schema'
import { NEWEST_FIRST, SUMMARY_COLUMNS } from '../db/transactions'
import { UserError } from '../errors'
import { sumByTag } from '../graphs/groups'
import { listTagLabels, tagsOfTransactions } from '../tags/store'

const PAGE_SIZE = 50
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export interface TransactionFilter {
  /** YYYY-MM, by day of booking (ADR-007) */
  month?: string
  /** Transactions that have at least one of these tags; UNTAGGED stands for those without any. Empty: all. */
  tags: string[]
  /** Id of the last transaction that is already known: continues after it */
  after?: number
}

/** Checks the untrusted query string: ?month=2031-07&tag=<id>&tag=untagged&after=123 */
export function parseFilter(query: Record<string, unknown>): TransactionFilter {
  const { month, after } = query
  const tags = query.tag === undefined ? [] : [query.tag].flat()
  if (month !== undefined && (typeof month !== 'string' || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month))) {
    throw new UserError('The month is not valid.')
  }
  if (after !== undefined && (typeof after !== 'string' || !/^\d{1,15}$/.test(after))) {
    throw new UserError('The position in the list is not valid.')
  }
  if (!tags.every(tag => typeof tag === 'string' && (tag === UNTAGGED || UUID.test(tag)))) {
    throw new UserError('The tag is not valid.')
  }
  return { month, tags: tags as string[], after: after === undefined ? undefined : Number(after) }
}

export async function listTransactions(tx: Tx, accountId: string, { month, tags, after }: TransactionFilter): Promise<TransactionPage> {
  const filter = matches(tx, accountId, { month, tags })
  // Continues by position instead of by number, so that nothing is skipped or repeated if an
  // import adds transactions in the meantime. The order is that of NEWEST_FIRST.
  const position = after === undefined
    ? undefined
    : sql`(${transactions.bookingDate}, ${transactions.id}) < (select t.booking_date, t.id from ${transactions} t where t.account_id = ${accountId} and t.id = ${after})`

  const [total] = await tx.select({ count: count() }).from(transactions).where(filter)
  // One more than needed shows whether there are more.
  const rows = await tx.select(SUMMARY_COLUMNS).from(transactions).where(and(filter, position))
    .orderBy(...NEWEST_FIRST).limit(PAGE_SIZE + 1)
  const page = rows.slice(0, PAGE_SIZE)
  const tagsOf = await tagsOfTransactions(tx, page.map(t => t.id))
  return {
    count: total?.count ?? 0,
    transactions: page.map(t => ({ ...t, tags: tagsOf.get(t.id) ?? [] })),
    hasMore: rows.length > PAGE_SIZE,
  }
}

/** Per day of the month, or per month if the filter has none. */
export async function sumTransactions(tx: Tx, accountId: string, { month, tags }: TransactionFilter): Promise<TransactionSums> {
  return {
    month: month ?? null,
    groups: await sumByTag(tx, month ? 'day' : 'month', matches(tx, accountId, { month, tags })),
    tags: await listTagLabels(tx, accountId),
  }
}

/** The list and the graph share this, so that they always show the same transactions. */
function matches(tx: Tx, accountId: string, { month, tags }: Pick<TransactionFilter, 'month' | 'tags'>): SQL | undefined {
  const firstDay = `${month}-01`
  return and(
    eq(transactions.accountId, accountId),
    month ? sql`${transactions.bookingDate} >= ${firstDay}::date and ${transactions.bookingDate} < ${firstDay}::date + interval '1 month'` : undefined,
    tags.length > 0 ? hasAnyTag(tx, tags) : undefined,
  )
}

function hasAnyTag(tx: Tx, tags: string[]): SQL | undefined {
  const ids = tags.filter(tag => tag !== UNTAGGED)
  const tagsOfRow = (condition?: SQL) => tx.select({ one: sql`1` }).from(transactionTags)
    .where(and(eq(transactionTags.transactionId, transactions.id), condition))
  return or(
    ids.length > 0 ? exists(tagsOfRow(inArray(transactionTags.tagId, ids))) : undefined,
    tags.includes(UNTAGGED) ? notExists(tagsOfRow()) : undefined,
  )
}
