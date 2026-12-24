// Shared by the app and the server.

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
