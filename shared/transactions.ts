// Shared by the app and the server.
import { MAX_TAG_PATTERN, type TagLabel } from './tags'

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

/** Longest text to search for. Every search can become the rule of a tag. */
export const MAX_SEARCH = MAX_TAG_PATTERN

/** One part of a list of transactions, newest first */
export interface TransactionPage {
  /** How many transactions the filter finds in total */
  count: number
  transactions: (TransactionSummary & { tags: TagLabel[] })[]
  hasMore: boolean
  /** How many more the search finds outside of the selected month. Only if there are both. */
  inOtherMonths?: number
}
