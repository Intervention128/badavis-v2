/** Integer cents as a decimal number, e.g. -123456 -> "-1234.56". Works on text, never on a float (ADR-004). */
export function centsToDecimal(cents: number): string {
  const digits = String(Math.abs(cents)).padStart(3, '0')
  return `${cents < 0 ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`
}
