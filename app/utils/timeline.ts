// Places periods on a calendar with one row per year.
import type { DataPeriod } from '#shared/graphs'

export interface TimelineBar {
  /** Index of the period this bar belongs to */
  index: number
  year: string
  /** Position in the year, from 0 (start of January) to 12 (end of December) */
  start: number
  end: number
}

/** Every month is equally wide, so that the months of all years line up. */
function position(day: string, edge: 'start' | 'end'): number {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number]
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return month - 1 + (edge === 'start' ? date - 1 : date) / daysInMonth
}

/** Splits all periods at the turn of the year. */
export function timelineBars(periods: Pick<DataPeriod, 'from' | 'to'>[]): TimelineBar[] {
  return periods.flatMap(({ from, to }, index) => {
    const [first, last] = [Number(from.slice(0, 4)), Number(to.slice(0, 4))]
    return Array.from({ length: last - first + 1 }, (_, i) => ({
      index,
      year: String(first + i),
      start: i === 0 ? position(from, 'start') : 0,
      end: first + i === last ? position(to, 'end') : 12,
    }))
  })
}
