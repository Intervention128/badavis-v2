// Postbank CSV export ("Umsätze"). Three tables in one file:
//
//   Umsätze
//   Konto;Filial-/Kontonummer;IBAN;Währung
//   <account>
//
//   <from> - <to>
//   Letzter Kontostand;;;;<balance before the first transaction>;EUR
//   Vorgemerkte und noch nicht gebuchte Umsätze sind nicht Bestandteil dieser Übersicht.
//   Buchungstag;Wert;Umsatzart;...
//   <transactions, newest first>
//   Kontostand;<date>;;;<balance after the last transaction>;EUR
import { readCsv, type CsvRow } from '../csv'
import { ImportError, type StatementTransaction } from '../statement'
import type { Translator } from './index'
import { cellReader, checkDebitCredit, expectColumns, findRow, parseGermanAmount, parseGermanDate } from './utility'

const ACCOUNT_COLUMNS = ['Konto', 'Filial-/Kontonummer', 'IBAN', 'Währung']

const COLUMNS = [
  'Buchungstag', 'Wert', 'Umsatzart', 'Begünstigter / Auftraggeber', 'Verwendungszweck',
  'IBAN / Kontonummer', 'BIC', 'Kundenreferenz', 'Mandatsreferenz', 'Gläubiger ID',
  'Fremde Gebühren', 'Betrag', 'Abweichender Empfänger', 'Anzahl der Aufträge',
  'Anzahl der Schecks', 'Soll', 'Haben', 'Währung',
] as const
type Column = typeof COLUMNS[number]

/** Columns without a field of their own in StatementTransaction */
const EXTRA_COLUMNS: Column[] = ['Fremde Gebühren', 'Abweichender Empfänger', 'Anzahl der Aufträge', 'Anzahl der Schecks']

export const postbank: Translator = {
  id: 'postbank-csv',
  name: 'Postbank',

  matches: text => /^Umsätze\s/.test(text) && text.includes(COLUMNS.slice(0, 3).join(';')),

  translate(text) {
    const rows = readCsv(text, ';')

    const accountHeader = findRow(rows, 'Konto')
    expectColumns(accountHeader.row, ACCOUNT_COLUMNS)
    const accountRow = rows[accountHeader.index + 1]
    const iban = (accountRow?.cells[2] ?? '').replaceAll(/\s/g, '')
    const currency = accountRow?.cells[3] ?? ''

    const periodRow = rows[accountHeader.index + 2]
    const period = /^(\S+) - (\S+)$/.exec(periodRow?.cells[0]?.trim() ?? '')
    if (!periodRow || !period) throw new ImportError('The period ("<date> - <date>") is missing below the account.')
    const from = parseGermanDate(period[1]!, periodRow.line)
    const periodEnd = parseGermanDate(period[2]!, periodRow.line)

    const opening = findRow(rows, 'Letzter Kontostand').row
    const header = findRow(rows, 'Buchungstag')
    expectColumns(header.row, COLUMNS)

    // The closing balance must be the very last row. If it is missing, the file was cut off.
    const closing = rows.at(-1)!
    if (closing.cells[0] !== 'Kontostand') {
      throw new ImportError('The closing balance ("Kontostand") is missing at the end. Is the file complete?')
    }
    // The file only vouches for the days up to its closing balance.
    const balanceDate = parseGermanDate(closing.cells[1] ?? '', closing.line)

    return {
      iban,
      currency,
      from,
      to: balanceDate < periodEnd ? balanceDate : periodEnd,
      openingBalance: readBalance(opening, currency),
      closingBalance: readBalance(closing, currency),
      transactions: rows.slice(header.index + 1, -1).map(row => readTransaction(row, currency)).reverse(),
    }
  },
}

function readBalance(row: CsvRow, currency: string): number {
  if (row.cells[5] !== currency) throw new ImportError(`Line ${row.line}: the balance is not in ${currency}.`)
  return parseGermanAmount(row.cells[4] ?? '', row.line)
}

function readTransaction(row: CsvRow, currency: string): StatementTransaction {
  const { line } = row
  const get = cellReader(row, COLUMNS)
  if (get('Währung') !== currency) throw new ImportError(`Line ${line}: the transaction is not in ${currency}.`)

  const amount = parseGermanAmount(get('Betrag'), line)
  const optionalAmount = (column: Column) => get(column) === '' ? null : parseGermanAmount(get(column), line)
  checkDebitCredit(amount, optionalAmount('Soll'), optionalAmount('Haben'), line)

  return {
    bookingDate: parseGermanDate(get('Buchungstag'), line),
    valueDate: parseGermanDate(get('Wert'), line),
    amount,
    type: get('Umsatzart'),
    counterparty: get('Begünstigter / Auftraggeber'),
    counterpartyIban: get('IBAN / Kontonummer'),
    bic: get('BIC'),
    purpose: get('Verwendungszweck'),
    customerReference: get('Kundenreferenz'),
    mandateReference: get('Mandatsreferenz'),
    creditorId: get('Gläubiger ID'),
    extra: Object.fromEntries(EXTRA_COLUMNS.map(c => [c, get(c)]).filter(([, value]) => value !== '')),
  }
}
