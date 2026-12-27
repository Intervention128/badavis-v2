// Adds up the transactions of a bank account per month and tag (ADR-007).
import { asc, eq, sql } from 'drizzle-orm'
import type { GraphData, Month, MonthGroup } from '../../shared/graphs'
import type { Tx } from '../db/rls'
import { listTagLabels, TAG_ORDER } from '../tags/store'
import { toCents } from '../money'
import { imports, tags, transactions, transactionTags } from '../db/schema'
import { addDays, coverage, describePeriods, findGaps, findQuietPeriods, joinPeriods, readDailySums, sumBetween, type CoveredPeriod, type DailySums, type Gap, type Notice, type Period } from '../coverage'

export async function readGraphData(tx: Tx, accountId: string): Promise<GraphData> {
  const importRows = await tx
    .select({ from: imports.periodFrom, to: imports.periodTo, openingBalance: imports.openingBalance })
    .from(imports).where(eq(imports.accountId, accountId)).orderBy(asc(imports.createdAt))
  const tagLabels = await listTagLabels(tx, accountId)
  const daily = await readDailySums(tx, accountId)
  const groups = await readMonthGroups(tx, accountId)
  const periods = joinPeriods(coverage(importRows, daily))
  const gaps = findGaps(periods)
  const quietPeriods = periods.flatMap(p => findQuietPeriods(p.from, p.to, daily.map(d => d.day).filter(day => day >= p.from && day <= p.to)))
  return {
    months: buildMonths({ periods, gaps, quietPeriods, daily, groups }),
    periods: describePeriods(periods, gaps, quietPeriods),
    tags: tagLabels,
  }
}

/** Each transaction counts once, under its topmost tag. */
async function readMonthGroups(tx: Tx, accountId: string): Promise<Map<string, MonthGroup[]>> {
  const rows = await tx.execute<{ month: string, tag_id: string | null, amount: string, count: number }>(sql`
    select to_char(${transactions.bookingDate}, 'YYYY-MM') as month, top.tag_id, sum(${transactions.amount})::text as amount, count(*)::int as count
    from ${transactions}
    left join lateral (
      select ${transactionTags.tagId} as tag_id
      from ${transactionTags} join ${tags} on ${tags.id} = ${transactionTags.tagId}
      where ${transactionTags.transactionId} = ${transactions.id}
      order by ${sql.join(TAG_ORDER, sql`, `)}
      limit 1
    ) top on true
    where ${transactions.accountId} = ${accountId}
    -- Untagged income and spending have nothing to do with each other, so they stay apart.
    group by month, top.tag_id, case when top.tag_id is null then ${transactions.amount} > 0 end`)

  const result = new Map<string, MonthGroup[]>()
  for (const row of rows) {
    result.set(row.month, [...result.get(row.month) ?? [], { tagId: row.tag_id, amount: toCents(row.amount), count: row.count }])
  }
  return result
}

interface MonthsInput {
  /** What is known without interruption, oldest first */
  periods: CoveredPeriod[]
  gaps: Gap[]
  quietPeriods: Notice[]
  daily: DailySums
  groups: Map<string, MonthGroup[]>
}

function buildMonths({ periods, gaps, quietPeriods, daily, groups }: MonthsInput): Month[] {
  const [first, last] = [periods[0], periods.at(-1)]
  if (!first || !last) return []

  const months: Month[] = []
  for (let month = first.from.slice(0, 7); month <= last.to.slice(0, 7); month = nextMonth(month)) {
    const firstDay = `${month}-01`
    const lastDay = addDays(`${nextMonth(month)}-01`, -1)
    const isInMonth = (p: Period) => p.from <= lastDay && p.to >= firstDay
    const known = periods.filter(isInMonth)
    const [start, end] = [known[0], known.at(-1)]
    const monthGroups = groups.get(month) ?? []

    const monthGaps = gaps.filter(isInMonth)
    const warnings = monthGaps.filter(g => g.level === 'warning').map(g => g.text)
    const hints = [...monthGaps.filter(g => g.level === 'hint'), ...quietPeriods.filter(isInMonth)].map(g => g.text)
    // Nothing is known about the balance beyond the first and last import, so any missing day counts.
    if (first.from > firstDay && first.from <= lastDay) hints.push(`The imported data starts on ${first.from}.`)
    if (last.to < lastDay && last.to >= firstDay) hints.push(`The imported data ends on ${last.to}.`)

    if (!start || !end) {
      if (monthGroups.length > 0) throw new Error(`${month} has transactions outside of all imports`)
      months.push({ month, isComplete: false, from: null, to: null, openingBalance: 0, closingBalance: 0, missing: 0, groups: [], warnings, hints })
      continue
    }

    const from = start.from > firstDay ? start.from : firstDay
    const to = end.to < lastDay ? end.to : lastDay
    const openingBalance = start.openingBalance + sumBetween(daily, start.from, addDays(from, -1))
    const closingBalance = end.openingBalance + sumBetween(daily, end.from, to)
    const missing = closingBalance - openingBalance - monthGroups.reduce((sum, g) => sum + g.amount, 0)
    // Without a gap, every cent of the change must be explained (requirement 2.4).
    if (known.length === 1 && missing !== 0) throw new Error(`The transactions of ${month} do not add up to its balances`)

    months.push({
      month,
      isComplete: monthGaps.length === 0 && from === firstDay && to === lastDay,
      from,
      to,
      openingBalance,
      closingBalance,
      missing,
      groups: monthGroups,
      warnings,
      hints,
    })
  }
  return months
}

function nextMonth(month: string): string {
  // The 1st plus 31 days is always in the next month.
  return addDays(`${month}-01`, 31).slice(0, 7)
}
