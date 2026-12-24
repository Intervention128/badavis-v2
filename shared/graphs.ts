// Data behind the graphs (ADR-007), shared by the app and the server. Amounts are integer cents.
import type { TagLabel } from './tags'

/** All transactions of one month that count under the same tag, added up. */
export interface MonthGroup {
  /** null: untagged. Untagged income and untagged spending are separate groups. */
  tagId: string | null
  amount: number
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

export interface GraphData {
  /** Every month from the first to the last import, oldest first */
  months: Month[]
  tags: TagLabel[]
}
