// Shared by the app and the server.
import type { TagLabel } from './tags'

/** What a list shows of a transaction. The amount is in integer cents. */
export interface TransactionSummary {
  id: number
  /** ISO date */
  bookingDate: string
  counterparty: string
  purpose: string
  type: string
  amount: number
}

/** Takes the place of a tag's id when filtering: transactions without any tag */
export const UNTAGGED = 'untagged'

/** One part of a list of transactions, newest first */
export interface TransactionPage {
  /** How many transactions the filter finds in total */
  count: number
  transactions: (TransactionSummary & { tags: TagLabel[] })[]
  hasMore: boolean
}
