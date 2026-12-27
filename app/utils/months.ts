/** Months shown at once in the bar chart */
export const MONTHS_PER_PAGE = 12

/**
 * One year back or ahead: moves both the first visible and the selected month (as indexes), as far
 * as there is data. The selected month stays visible.
 */
export function moveYear({ first, selected, count }: { first: number, selected: number, count: number }, by: -1 | 1) {
  const step = by * MONTHS_PER_PAGE
  return {
    first: Math.max(0, Math.min(first + step, count - MONTHS_PER_PAGE)),
    selected: Math.max(0, Math.min(selected + step, count - 1)),
  }
}
