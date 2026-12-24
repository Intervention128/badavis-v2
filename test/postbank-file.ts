// Builds Postbank exports for tests. All names, numbers and amounts are invented.
export interface TestRow {
  date: string
  amount: string
  party?: string
  purpose?: string
  /** Overrides for single cells, by column index */
  cells?: Record<number, string>
}

export const TEST_IBAN = 'DE00111122223333444455'

export interface FileOptions {
  period: [string, string]
  opening: string
  closing: string
  /** Newest first, like the bank does it */
  rows: TestRow[]
  iban?: string
  currency?: string
}

export function postbankFile(options: FileOptions): string {
  const { period: [from, to], opening, closing, rows, iban = TEST_IBAN, currency = 'EUR' } = options
  const lines = rows.map(({ date, amount, party = 'Testladen', purpose = 'Einkauf', cells = {} }) => {
    const row = [date, date, 'SEPA Lastschrift', party, purpose, 'DE99', '', '', '', '', '', amount, '', '', '',
      amount.startsWith('-') ? amount : '', amount.startsWith('-') ? '' : amount, currency]
    for (const [index, value] of Object.entries(cells)) row[Number(index)] = value
    return row.join(';')
  })
  return [
    '\uFEFFUmsätze',
    'Konto;Filial-/Kontonummer;IBAN;Währung',
    `Testkonto;000 1111111 00;${iban};${currency}`,
    '',
    `${from} - ${to}`,
    `Letzter Kontostand;;;;${opening};${currency}`,
    'Vorgemerkte und noch nicht gebuchte Umsätze sind nicht Bestandteil dieser Übersicht.',
    'Buchungstag;Wert;Umsatzart;Begünstigter / Auftraggeber;Verwendungszweck;IBAN / Kontonummer;BIC;Kundenreferenz;Mandatsreferenz;Gläubiger ID;Fremde Gebühren;Betrag;Abweichender Empfänger;Anzahl der Aufträge;Anzahl der Schecks;Soll;Haben;Währung',
    ...lines,
    `Kontostand;${to};;;${closing};${currency}`,
  ].join('\n')
}

export const toBytes = (text: string) => new TextEncoder().encode(text)
