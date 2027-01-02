// Adds up transactions per day or month and tag, by the rules of ADR-007. Used by all graphs.
import { sql, type SQL } from 'drizzle-orm'
import type { PeriodGroup } from '../../shared/graphs'
import type { Tx } from '../db/rls'
import { tags, transactions, transactionTags } from '../db/schema'
import { toCents } from '../money'
import { TAG_ORDER } from '../tags/store'

const PERIOD_FORMATS = { day: 'YYYY-MM-DD', month: 'YYYY-MM' }

/** Each transaction counts once, under its topmost tag. `filter`: which transactions count at all. */
export async function sumByTag(tx: Tx, per: keyof typeof PERIOD_FORMATS, filter: SQL | undefined): Promise<PeriodGroup[]> {
  const rows = await tx.execute<{ period: string, tag_id: string | null, amount: string, count: number }>(sql`
    select to_char(${transactions.bookingDate}, ${PERIOD_FORMATS[per]}) as period, top.tag_id, sum(${transactions.amount})::text as amount, count(*)::int as count
    from ${transactions}
    left join lateral (
      select ${transactionTags.tagId} as tag_id
      from ${transactionTags} join ${tags} on ${tags.id} = ${transactionTags.tagId}
      where ${transactionTags.transactionId} = ${transactions.id}
      order by ${sql.join(TAG_ORDER, sql`, `)}
      limit 1
    ) top on true
    where ${filter}
    -- Untagged income and spending have nothing to do with each other, so they stay apart.
    group by period, top.tag_id, case when top.tag_id is null then ${transactions.amount} > 0 end`)
  return rows.map(row => ({ period: row.period, tagId: row.tag_id, amount: toCents(row.amount), count: row.count }))
}
