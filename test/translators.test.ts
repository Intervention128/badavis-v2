import { describe, expect, it } from 'vitest'
import { readCsv } from '../server/import/csv'
import { readStatementFile } from '../server/import/translators'
import { parseGermanAmount, parseGermanDate } from '../server/import/translators/utility'
import { postbankFile, TEST_IBAN, toBytes } from './postbank-file'

describe('parseGermanAmount', () => {
  it.each([
    ['0', 0], ['-0', 0], ['7', 700], ['-3', -300], ['8,1', 810], ['-0,07', -7], ['0,29', 29],
    ['1.234', 123400], ['-12.345,6', -1234560], ['1.234.567,89', 123456789], ['1234,56', 123456],
  ])('reads %s', (text, cents) => {
    expect(parseGermanAmount(text, 1)).toBe(cents)
  })

  it.each(['', ' 1', '1.5', '1,234', '12.34,5', '1.2345', '+1', '--1', '1e3', '1,', ',5', '1 000', '99999999999999999'])('refuses "%s"', (text) => {
    expect(() => parseGermanAmount(text, 1)).toThrow('Line 1')
  })
})

describe('parseGermanDate', () => {
  it.each([['1.2.2031', '2031-02-01'], ['01.2.2031', '2031-02-01'], ['29.02.2032', '2032-02-29']])('reads %s', (text, iso) => {
    expect(parseGermanDate(text, 1)).toBe(iso)
  })

  it.each(['', '31.2.2031', '29.2.2031', '1.13.2031', '0.1.2031', '1.1.31', '2031-01-01'])('refuses "%s"', (text) => {
    expect(() => parseGermanDate(text, 1)).toThrow('Line 1')
  })
})

describe('readCsv', () => {
  it('handles quotes, escaped quotes, delimiters and line breaks inside quotes, and CRLF', () => {
    expect(readCsv('a;"b;""c"""\r\n\r\n"x\ny";\nlast', ';')).toEqual([
      { line: 1, cells: ['a', 'b;"c"'] },
      { line: 3, cells: ['x\ny', ''] },
      { line: 5, cells: ['last'] },
    ])
  })

  it('keeps quotes inside an unquoted field', () => {
    expect(readCsv('a "b" c;d', ';')[0]!.cells).toEqual(['a "b" c', 'd'])
  })

  it('refuses broken quoting', () => {
    expect(() => readCsv('a\n"b;c', ';')).toThrow('Line 2')
    expect(() => readCsv('"a"b;c', ';')).toThrow('Line 1')
  })
})

describe('Postbank translator', () => {
  const valid = {
    period: ['1.4.2031', '03.04.2031'] as [string, string],
    opening: '1.000,5',
    closing: '2.187,38',
    rows: [
      { date: '3.4.2031', amount: '1.200', party: 'Arbeitgeber' },
      { date: '02.4.2031', amount: '-13,12', cells: { 10: '-0,5' } },
    ],
  }
  const read = (text: string) => readStatementFile(toBytes(text)).statement

  it('reads a complete file, oldest transaction first', () => {
    const { source, statement } = readStatementFile(toBytes(postbankFile(valid)))
    expect(source).toBe('postbank-csv')
    expect(statement).toMatchObject({
      iban: TEST_IBAN, currency: 'EUR', from: '2031-04-01', to: '2031-04-03', openingBalance: 100050, closingBalance: 218738,
    })
    expect(statement.transactions.map(t => [t.bookingDate, t.amount, t.counterparty])).toEqual([
      ['2031-04-02', -1312, 'Testladen'],
      ['2031-04-03', 120000, 'Arbeitgeber'],
    ])
    expect(statement.transactions[0]!.extra).toEqual({ 'Fremde Gebühren': '-0,5' })
  })

  it('reads Windows-1252 files', () => {
    const latin1 = Uint8Array.from(postbankFile(valid).slice(1), c => c.charCodeAt(0))
    expect(readStatementFile(latin1).statement.transactions).toHaveLength(2)
  })

  it('refuses a wrong closing balance', () => {
    expect(() => read(postbankFile({ ...valid, closing: '2.187,39' }))).toThrow('do not add up')
  })

  it.each([
    ['both Soll and Haben', { 16: '13,12' }, 'exactly one'],
    ['neither Soll nor Haben', { 15: '' }, 'exactly one'],
    ['a different Soll', { 15: '-13,13' }, 'does not match'],
    ['a debit in the credit column', { 15: '', 16: '-13,12' }, 'does not match'],
    ['another currency', { 17: 'USD' }, 'not in EUR'],
    ['an extra column', { 17: 'EUR;x' }, 'expected 18 columns'],
    ['a date outside the period', { 0: '4.4.2031' }, 'outside the period'],
  ])('refuses %s', (_, cells, message) => {
    const [first, second] = valid.rows
    expect(() => read(postbankFile({ ...valid, rows: [first!, { ...second!, cells }] }))).toThrow(message)
  })

  it('refuses a truncated file', () => {
    expect(() => read(postbankFile(valid).split('\n').slice(0, -1).join('\n'))).toThrow('Is the file complete')
  })

  it('refuses changed columns', () => {
    expect(() => read(postbankFile(valid).replace(';Betrag;', ';Summe;'))).toThrow('columns differ')
  })

  it.each([
    ['a currency that is no currency code', { currency: 'Euro' }, 'currency'],
    ['something that is no IBAN', { iban: 'Girokonto' }, 'IBAN'],
    ['a period in the distant future', { period: ['1.12.9999', '31.12.9999'] as [string, string], closing: '1.000,5', rows: [] }, 'between 1970 and 2100'],
    ['a period in the distant past', { period: ['1.1.0000', '3.4.2031'] as [string, string] }, 'between 1970 and 2100'],
    ['a value date in the distant future', { rows: [{ ...valid.rows[0]!, cells: { 1: '3.4.9999' } }, valid.rows[1]!] }, 'between 1970 and 2100'],
    ['characters that cannot be stored', { rows: [{ ...valid.rows[0]!, purpose: 'a\0b' }, valid.rows[1]!] }, 'not a text file'],
  ])('refuses %s', (_, change, message) => {
    expect(() => read(postbankFile({ ...valid, ...change }))).toThrow(message)
  })

  it('refuses unknown files', () => {
    expect(() => read('Date,Amount\n2031-01-01,5')).toThrow('not known')
  })
})
