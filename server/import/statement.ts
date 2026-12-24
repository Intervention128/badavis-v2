// What every import source has to deliver, no matter if it is a CSV export or, later, FinTS
// (ADR-003). Everything behind this interface (duplicates, gaps, balances, storage) is shared.

import { centsToDecimal } from '../../shared/money'
import { UserError } from '../errors'

/** Something is wrong with the imported data. */
export class ImportError extends UserError {
  override name = 'ImportError'
}

export interface StatementTransaction {
  /** ISO dates, YYYY-MM-DD */
  bookingDate: string
  valueDate: string
  /** Signed integer cents: negative = money leaves the account (ADR-004) */
  amount: number
  /** The bank's own name for the kind of transaction. Text fields are '' if the source has no value. */
  type: string
  counterparty: string
  counterpartyIban: string
  bic: string
  purpose: string
  customerReference: string
  mandateReference: string
  creditorId: string
  /** Any other non-empty fields of the source. They count when looking for duplicates. */
  extra: Record<string, string>
}

export interface Statement {
  iban: string
  /** All amounts are in this currency. */
  currency: string
  /** The period this statement covers completely, both days included (ISO dates). */
  from: string
  to: string
  /** Balances in integer cents, before the first and after the last transaction. */
  openingBalance: number
  closingBalance: number
  /** Oldest first. */
  transactions: StatementTransaction[]
}

/** No bank has data from outside of this. A typo in a year must not create centuries of months. */
const [FIRST_DAY, LAST_DAY] = ['1970-01-01', '2100-12-31']

/**
 * The checks every statement has to pass, whatever its source (ADR-004). Throws an ImportError.
 */
export function checkStatement(statement: Statement): void {
  const { from, to, openingBalance, closingBalance, transactions } = statement

  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(statement.iban)) throw new ImportError('The file contains no valid IBAN.')
  if (!/^[A-Z]{3}$/.test(statement.currency)) throw new ImportError(`"${statement.currency}" is not a valid currency code, such as EUR.`)
  for (const day of [from, to, ...transactions.map(t => t.valueDate)]) {
    if (day < FIRST_DAY || day > LAST_DAY) throw new ImportError(`The file contains the date ${day}. Only dates between 1970 and 2100 are possible.`)
  }
  if (from > to) throw new ImportError(`The period starts (${from}) after it ends (${to}).`)

  let balance = openingBalance
  for (const { bookingDate, amount } of transactions) {
    if (bookingDate < from || bookingDate > to) {
      throw new ImportError(`A transaction on ${bookingDate} is outside the period of the file (${from} to ${to}).`)
    }
    balance += amount
    if (!Number.isSafeInteger(balance)) throw new ImportError('The amounts are too large to be added up exactly.')
  }

  if (balance !== closingBalance) {
    throw new ImportError(
      `The transactions do not add up to the balance: expected ${centsToDecimal(closingBalance)} at the end, `
      + `but the opening balance plus all transactions is ${centsToDecimal(balance)}. Nothing was imported.`,
    )
  }
}
