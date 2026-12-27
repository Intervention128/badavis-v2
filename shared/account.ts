// Shared by the app and the server.

/** One bank account with its imports, newest first. Amounts are integer cents. */
export interface AccountDetails {
  account: { id: string, name: string, iban: string | null, currency: string }
  imports: { id: string, from: string, to: string, openingBalance: number, closingBalance: number }[]
  transactionCount: number
}
