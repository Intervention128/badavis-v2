// Data behind the graphs (ADR-007), shared by the app and the server. Amounts are integer cents.
import type { TagLabel } from './tags'

/** All transactions of one period that count under the same tag, added up. */
export interface MonthGroup {
  /** null: untagged. Untagged income and untagged spending are separate groups. */
  tagId: string | null
  amount: number
  /** Number of transactions */
  count: number
}

export interface Month {
  /** YYYY-MM */
  month: string
  /** false: days of the month are not imported, or transactions are missing. */
  isComplete: boolean
  /** First and last imported day in this month (ISO dates), null if there is none */
  from: string | null
  to: string | null
  /** Balances before `from` and after `to` */
  openingBalance: number
  closingBalance: number
  /** Change of the balance that no imported transaction explains */
  missing: number
  groups: MonthGroup[]
  /** The same messages an import shows, by the same rules (ADR-003, ADR-007) */
  warnings: string[]
  hints: string[]
}

/**
 * complete: no sign of missing data, by the rules of ADR-003
 * missing: the balances before and after do not match, so transactions are missing
 * unclear: not imported for longer, but the balances match
 * quiet: imported, but without any transaction for longer
 */
export type DataPeriodKind = 'complete' | 'missing' | 'unclear' | 'quiet'

/** A stretch of time and what is known about its data. */
export interface DataPeriod {
  kind: DataPeriodKind
  /** Both days included (ISO dates) */
  from: string
  to: string
  /**
   * Length in days. 0: no day is missing, but the balances on the two days `from` and `to` do not
   * fit together.
   */
  days: number
  /** Change of the balance that no imported transaction explains */
  missing: number
}

export interface GraphData {
  /** Every month from the first to the last import, oldest first */
  months: Month[]
  /** Complete periods first, then what lies between or, if quiet, within them */
  periods: DataPeriod[]
  tags: TagLabel[]
}

/** A group within one day (YYYY-MM-DD) or month (YYYY-MM) */
export interface PeriodGroup extends MonthGroup {
  period: string
}

/** Filtered transactions, added up for the graph of the transaction explorer */
export interface TransactionSums {
  /** The month whose days are added up; null: all months are, each as a whole */
  month: string | null
  /** In no particular order. Periods without transactions are left out. */
  groups: PeriodGroup[]
  /** All tags of the account, most important first */
  tags: TagLabel[]
}
