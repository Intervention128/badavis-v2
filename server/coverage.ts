// Which periods are known, and where data is or may be missing (ADR-003).
import { eq, sql } from 'drizzle-orm'
import type { DataPeriod } from '../shared/graphs'
import { centsToDecimal } from '../shared/money'
import type { Tx } from './db/rls'
import { transactions } from './db/schema'
import { toCents } from './money'

/** Gaps up to this many days are assumed to be days without transactions (ADR-003). */
const MAX_SILENT_GAP_DAYS = 5

/** Sum of all stored transactions per day, in cents */
export type DailySums = { day: string, sum: number }[]

export interface Period {
  from: string
  to: string
}

/** What an import says: complete from the first to the last day, starting with this balance */
export interface KnownPeriod extends Period {
  openingBalance: number
}

export interface CoveredPeriod extends KnownPeriod {
  closingBalance: number
}

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Number of whole days strictly between two dates */
function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) - 1
}

/** Both days included */
export function sumBetween(daily: DailySums, from: string, to: string): number {
  return daily.reduce((sum, d) => d.day >= from && d.day <= to ? sum + d.sum : sum, 0)
}

/** For sorting: oldest first */
export const byStart = (a: Period, b: Period) => a.from < b.from ? -1 : a.from > b.from ? 1 : 0

/** Merges the overlapping periods of all imports, with the balance at both ends of each result. */
export function coverage(known: KnownPeriod[], daily: DailySums): CoveredPeriod[] {
  const merged: CoveredPeriod[] = []
  for (const period of [...known].sort(byStart)) {
    const last = merged.at(-1)
    if (last && period.from <= last.to) {
      if (period.to > last.to) last.to = period.to
    }
    else merged.push({ ...period, closingBalance: 0 })
  }
  for (const period of merged) {
    period.closingBalance = period.openingBalance + sumBetween(daily, period.from, period.to)
  }
  return merged
}

/**
 * Joins periods with no sign of missing data between them: the balances match, and the gap is
 * short enough to be ignored (ADR-003). describeGap() has something to say about all other borders.
 */
export function joinPeriods(covered: CoveredPeriod[]): CoveredPeriod[] {
  const joined: CoveredPeriod[] = []
  for (const period of covered) {
    const last = joined.at(-1)
    if (last && !describeGap(last, period)) {
      last.to = period.to
      last.closingBalance = period.closingBalance
    }
    else joined.push({ ...period })
  }
  return joined
}

/**
 * The rules of ADR-003 for the border between two known periods: a warning if the balances differ,
 * a hint if they match but the gap is long, otherwise nothing. Used by the import and the graphs.
 */
export function describeGap(left: CoveredPeriod, right: CoveredPeriod): { level: 'warning' | 'hint', text: string } | undefined {
  const days = daysBetween(left.to, right.from)
  const difference = right.openingBalance - left.closingBalance
  const where = days > 0
    ? `between ${left.to} and ${right.from} (${days} day${days === 1 ? '' : 's'} not imported)`
    : `around ${left.to}`
  if (difference !== 0) {
    return { level: 'warning', text: `Transactions are missing ${where}: the balance changes by ${centsToDecimal(difference)} in between.` }
  }
  if (days > MAX_SILENT_GAP_DAYS) {
    return { level: 'hint', text: `There may be transactions missing ${where}. The balance is the same before and after.` }
  }
}

export interface Notice extends Period {
  days: number
  text: string
}

export interface Gap extends Notice {
  level: 'warning' | 'hint'
  /** Change of the balance from one side to the other */
  difference: number
}

/** The gaps between periods from joinPeriods(), where every border is worth mentioning. */
export function findGaps(joined: CoveredPeriod[]): Gap[] {
  return joined.slice(1).map((right, i) => {
    const left = joined[i]!
    const days = daysBetween(left.to, right.from)
    return {
      // The days in between, or the two days around the border if no day is missing
      from: days > 0 ? addDays(left.to, 1) : left.to,
      to: days > 0 ? addDays(right.from, -1) : right.from,
      days,
      difference: right.openingBalance - left.closingBalance,
      ...describeGap(left, right)!,
    }
  })
}

/** Everything that is known about the data, for the metadata view. */
export function describePeriods(joined: CoveredPeriod[], gaps: Gap[], quiet: Notice[]): DataPeriod[] {
  return [
    ...joined.map(({ from, to }) => ({ kind: 'complete' as const, from, to, days: daysBetween(from, to) + 2, missing: 0 })),
    ...quiet.map(({ from, to, days }) => ({ kind: 'quiet' as const, from, to, days, missing: 0 })),
    ...gaps.map(({ from, to, days, difference }) => ({ kind: difference === 0 ? 'unclear' as const : 'missing' as const, from, to, days, missing: difference })),
  ]
}

/** Looks at the borders between the period containing `added` and its neighbours. */
export function checkJunctions(covered: CoveredPeriod[], added: Period): { warnings: string[], hints: string[] } {
  const current = covered.findIndex(p => p.from <= added.from && added.to <= p.to)
  const result = { warnings: [] as string[], hints: [] as string[] }
  for (const [left, right] of [[covered[current - 1], covered[current]], [covered[current], covered[current + 1]]]) {
    const gap = left && right && describeGap(left, right)
    if (gap) result[gap.level === 'warning' ? 'warnings' : 'hints'].push(gap.text)
  }
  return result
}

/** Longer stretches without any transaction, although everything is imported (ADR-003). */
export function findQuietPeriods(from: string, to: string, bookingDates: string[]): Notice[] {
  // The days just outside the period act as the first and last known day.
  const days = [addDays(from, -1), ...[...bookingDates].sort(), addDays(to, 1)]
  const quiet: Notice[] = []
  for (let i = 1; i < days.length; i++) {
    const count = daysBetween(days[i - 1]!, days[i]!)
    if (count > MAX_SILENT_GAP_DAYS) {
      const [first, last] = [addDays(days[i - 1]!, 1), addDays(days[i]!, -1)]
      quiet.push({ from: first, to: last, days: count, text: `No transactions from ${first} to ${last} (${count} days). The balances add up.` })
    }
  }
  return quiet
}

export async function readDailySums(tx: Tx, accountId: string): Promise<DailySums> {
  const rows = await tx
    .select({ day: transactions.bookingDate, sum: sql<string>`sum(${transactions.amount})::text` })
    .from(transactions)
    .where(eq(transactions.accountId, accountId))
    .groupBy(transactions.bookingDate)
  return rows.map(({ day, sum }) => ({ day, sum: toCents(sum) }))
}
