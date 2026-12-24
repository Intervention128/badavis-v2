// Translators turn the export file of one bank into a Statement (see ../statement.ts).
//
// To support another bank:
//   1. Copy postbank.ts to a new file in this folder and adapt it. ../csv.ts reads CSV, and utility.ts has the
//      other building blocks: amounts and dates, finding rows and checking columns.
//   2. Add it to the list below.
// A translator only reads the file. Balances, duplicates and gaps are checked for all banks alike.
import { checkStatement, ImportError, type Statement } from '../statement'
import { postbank } from './postbank'
import { decodeText } from './utility'

export interface Translator {
  /** Stored with each import. Never change it later. */
  id: string
  /** Shown to the user */
  name: string
  /** Does this file come from this bank? Must not throw. */
  matches(text: string): boolean
  /** Reads the file. Throws an ImportError if anything is unexpected: refusing beats guessing. */
  translate(text: string): Statement
}

const translators: Translator[] = [
  postbank,
]

/** Finds the right translator for a file and returns its checked content. */
export function readStatementFile(bytes: Uint8Array): { source: string, statement: Statement } {
  const text = decodeText(bytes)
  // PostgreSQL cannot store the NUL character, and no text file contains it.
  if (text.includes('\0')) throw new ImportError('This is not a text file.')
  const translator = translators.find(t => t.matches(text))
  if (!translator) {
    throw new ImportError(`This file format is not known. Supported: CSV exports from ${translators.map(t => t.name).join(', ')}.`)
  }
  const statement = translator.translate(text)
  checkStatement(statement)
  return { source: translator.id, statement }
}
