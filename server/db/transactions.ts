import { desc } from 'drizzle-orm'
import { transactions } from './schema'

/** What a list of transactions shows (TransactionSummary in shared/) */
export const SUMMARY_COLUMNS = {
  id: transactions.id,
  bookingDate: transactions.bookingDate,
  counterparty: transactions.counterparty,
  purpose: transactions.purpose,
  type: transactions.type,
  amount: transactions.amount,
}

export const NEWEST_FIRST = [desc(transactions.bookingDate), desc(transactions.id)]
