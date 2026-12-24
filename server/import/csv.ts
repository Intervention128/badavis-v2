// A small, strict CSV parser (ADR-005).
import { ImportError } from './statement'

export interface CsvRow {
  /** Line number in the file, for error messages */
  line: number
  cells: string[]
}

/**
 * Splits CSV text into rows (RFC 4180, with any delimiter). Blank lines are skipped.
 * Deliberately strict: broken quoting is an error, never a guess.
 */
export function readCsv(text: string, delimiter: string): CsvRow[] {
  const rows: CsvRow[] = []
  let cells: string[] = []
  let line = 1
  let rowLine = 1
  let pos = 0

  while (pos < text.length) {
    // One cell per iteration
    let cell = ''
    if (text[pos] === '"') {
      const startLine = line
      pos++
      while (true) {
        const end = text.indexOf('"', pos)
        if (end === -1) throw new ImportError(`Line ${startLine}: a quoted field is never closed.`)
        cell += text.slice(pos, end)
        pos = end + 1
        if (text[pos] !== '"') break
        cell += '"' // "" inside quotes stands for one "
        pos++
      }
      line += cell.split('\n').length - 1
    }
    else {
      const start = pos
      while (pos < text.length && text[pos] !== delimiter && text[pos] !== '\n' && text[pos] !== '\r') pos++
      cell = text.slice(start, pos)
    }
    cells.push(cell)

    // What ends the cell?
    if (text[pos] === delimiter) {
      pos++
      if (pos < text.length) continue
      cells.push('') // the file ends right after a delimiter
    }
    else if (text.startsWith('\r\n', pos)) pos += 2
    else if (text[pos] === '\n') pos++
    else if (pos < text.length) throw new ImportError(`Line ${line}: unexpected character after a field.`)

    if (cells.length > 1 || cells[0] !== '') rows.push({ line: rowLine, cells })
    cells = []
    line++
    rowLine = line
  }
  return rows
}
