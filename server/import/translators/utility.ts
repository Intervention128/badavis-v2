// Building blocks for translators, independent of any bank. Everything here is strict:
// unexpected input throws an ImportError with the line number, instead of being guessed at.
import type { CsvRow } from '../csv'
import { ImportError } from '../statement'

/** Decodes a file as UTF-8 or, if it is not valid UTF-8, as Windows-1252 (common for German banks). */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes) // also removes a byte order mark
  }
  catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/**
 * Parses a German amount such as "-3.000", "4,5" or "1.234,56" to integer cents,
 * without ever using floating point (ADR-004). Anything else is refused.
 */
export function parseGermanAmount(text: string, line: number): number {
  const match = /^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(text)
  if (!match) throw new ImportError(`Line ${line}: "${text}" is not a valid amount.`)
  const [, sign, whole = '', fraction = ''] = match
  const cents = Number(whole.replaceAll('.', '') + fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents)) throw new ImportError(`Line ${line}: the amount "${text}" is too large.`)
  return sign && cents !== 0 ? -cents : cents
}

/** Parses D.M.YYYY, with or without leading zeros, to an ISO date. */
export function parseGermanDate(text: string, line: number): string {
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text)
  if (match) {
    const [, day = '', month = '', year = ''] = match
    const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
    const date = new Date(`${iso}T00:00:00Z`)
    // The round trip refuses days that do not exist, such as 31.2.
    if (!Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso)) return iso
  }
  throw new ImportError(`Line ${line}: "${text}" is not a valid date.`)
}

/** Finds the first row whose first cell is exactly `firstCell`. */
export function findRow(rows: CsvRow[], firstCell: string): { index: number, row: CsvRow } {
  const index = rows.findIndex(r => r.cells[0] === firstCell)
  const row = rows[index]
  if (!row) throw new ImportError(`The line starting with "${firstCell}" is missing.`)
  return { index, row }
}

/** Checks that a header row has exactly the expected column names, in this order. */
export function expectColumns(row: CsvRow, expected: readonly string[]): void {
  if (row.cells.length !== expected.length || expected.some((name, i) => row.cells[i] !== name)) {
    throw new ImportError(`Line ${row.line}: the columns differ from the known format. The bank may have changed its export.`)
  }
}

/** Returns a function that reads the cells of a row by column name, without surrounding spaces. */
export function cellReader<Column extends string>(row: CsvRow, columns: readonly Column[]): (column: Column) => string {
  if (row.cells.length !== columns.length) {
    throw new ImportError(`Line ${row.line}: expected ${columns.length} columns, found ${row.cells.length}.`)
  }
  return column => row.cells[columns.indexOf(column)]!.trim()
}

/**
 * For banks that state each amount twice: once signed, and once in a debit or a credit column.
 * Exactly one of the two must be filled, and it must agree with the amount (ADR-004).
 * All values are signed cents, so a debit is negative; null means the cell is empty.
 */
export function checkDebitCredit(amount: number, debit: number | null, credit: number | null, line: number): void {
  if ((debit === null) === (credit === null)) {
    throw new ImportError(`Line ${line}: exactly one of debit and credit must be filled.`)
  }
  if ((debit ?? credit) !== amount || (debit !== null ? amount > 0 : amount < 0)) {
    throw new ImportError(`Line ${line}: the amount does not match the ${debit !== null ? 'debit' : 'credit'} column.`)
  }
}
