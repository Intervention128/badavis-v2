/** A sum from PostgreSQL. It arrives as text, because it may be larger than JavaScript can represent exactly. */
export function toCents(sum: string): number {
  const cents = Number(sum)
  if (!Number.isSafeInteger(cents)) throw new Error('A sum exceeds the exact integer range')
  return cents
}
