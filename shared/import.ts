// Shared by the app and the server.

export const MAX_ACCOUNT_NAME = 100

/** Result of an import, or of its preview. Amounts are integer cents. */
export interface ImportResult {
  accountId: string
  iban: string
  currency: string
  /** First and last day covered (ISO dates) */
  from: string
  to: string
  openingBalance: number
  closingBalance: number
  newTransactions: number
  knownTransactions: number
  /** Signs that data is missing or changed. They never block the import. */
  warnings: string[]
  /** Longer gaps where the balances match, so probably nothing is wrong (ADR-003) */
  hints: string[]
}
