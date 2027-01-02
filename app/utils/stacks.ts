// Turns added-up transactions into stacked bars: one bar per day or month, one colour per tag (ADR-007).
import type { DataPeriod, Month, PeriodGroup } from '#shared/graphs'
import type { TagLabel } from '#shared/tags'

export interface StackPeriod {
  /** YYYY-MM-DD or YYYY-MM */
  period: string
  /** none: nothing is imported, so an empty bar does not mean that nothing happened. */
  imported: 'all' | 'part' | 'none'
}

/** All days of a month */
export function daysOfMonth(month: string, known: Pick<DataPeriod, 'kind' | 'from' | 'to'>[]): StackPeriod[] {
  const [year, number] = month.split('-').map(Number) as [number, number]
  const complete = known.filter(p => p.kind === 'complete')
  return Array.from({ length: new Date(Date.UTC(year, number, 0)).getUTCDate() }, (_, i) => {
    const day = `${month}-${String(i + 1).padStart(2, '0')}`
    return { period: day, imported: complete.some(p => p.from <= day && day <= p.to) ? 'all' : 'none' }
  })
}

/** January to December, also those before the first or after the last import */
export function monthsOfYear(year: string, months: Pick<Month, 'month' | 'isComplete' | 'from'>[]): StackPeriod[] {
  return Array.from({ length: 12 }, (_, i) => {
    const period = `${year}-${String(i + 1).padStart(2, '0')}`
    const month = months.find(m => m.month === period)
    return { period, imported: !month?.from ? 'none' : month.isComplete ? 'all' : 'part' }
  })
}

export interface Stack {
  id: string
  label: string
  /** null: a neutral colour */
  color: string | null
  /** Per period; null: no transactions */
  amounts: (number | null)[]
}

/** In the order of the hierarchy, so that a tag keeps its place in all bars; untagged at the outer end. */
export function tagStacks(periods: string[], groups: PeriodGroup[], tags: TagLabel[]): Stack[] {
  const stack = (id: string, label: string, color: string | null, belongs: (group: PeriodGroup) => boolean): Stack => {
    const own = new Map(groups.filter(belongs).map(g => [g.period, g.amount]))
    return { id, label, color, amounts: periods.map(period => own.get(period) ?? null) }
  }
  return [
    ...tags.map(tag => stack(tag.id, tag.name, tag.color, g => g.tagId === tag.id)),
    stack('untagged-income', 'Untagged', null, g => g.tagId === null && g.amount > 0),
    stack('untagged-spending', 'Untagged', null, g => g.tagId === null && g.amount <= 0),
  ].filter(s => s.amounts.some(amount => amount !== null))
}
