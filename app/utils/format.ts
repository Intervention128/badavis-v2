import { centsToDecimal } from '../../shared/money'

/** Formats integer cents, e.g. -123456 -> "-€1,234.56". Goes through text, never through a float (ADR-004). */
export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(centsToDecimal(cents) as `${number}`)
}

/** Formats an ISO date (without time), e.g. "2026-03-01" -> "1 Mar 2026". */
export function formatDate(day: string): string {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
}

/** Formats a month, e.g. "2026-03" -> "March 2026", or "Mar" in short. */
export function formatMonth(month: string, length: 'long' | 'short' = 'long'): string {
  const options: Intl.DateTimeFormatOptions = length === 'long' ? { month: 'long', year: 'numeric' } : { month: 'short' }
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`))
}

/** E.g. "1 transaction", "2 transactions" */
export function formatCount(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}
