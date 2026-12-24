// Turns the data of a month into what the graphs draw (ADR-007).
import type { Month, MonthGroup } from '#shared/graphs'
import type { TagLabel } from '#shared/tags'

/**
 * Income and spending of a month. Each tag counts as a whole: a refund lowers the spending of
 * its tag. The sum of both is always the sum of all transactions.
 */
export function monthTotals(month: Month): { income: number, spending: number } {
  let income = 0
  let spending = 0
  for (const { amount } of month.groups) {
    if (amount > 0) income += amount
    else spending += amount
  }
  return { income, spending }
}

export interface WaterfallStep {
  kind: 'balance' | 'tag' | 'untagged' | 'missing'
  label: string
  /** null: a neutral colour */
  color: string | null
  /** The balance itself, or the change */
  amount: number
  /** The bar reaches from one balance to the other */
  start: number
  end: number
}

/** From the opening balance through income and spending, largest first, to the closing balance. */
export function waterfallSteps(month: Month, tags: TagLabel[]): WaterfallStep[] {
  const { openingBalance, closingBalance } = month
  const isUntagged = (group: MonthGroup) => group.tagId === null ? 1 : 0
  const bySize = (a: MonthGroup, b: MonthGroup) =>
    isUntagged(a) - isUntagged(b) || Math.abs(b.amount) - Math.abs(a.amount)
  const ordered = [
    ...month.groups.filter(g => g.amount > 0).sort(bySize),
    ...month.groups.filter(g => g.amount < 0).sort(bySize),
  ]

  let balance = openingBalance
  const change = (kind: WaterfallStep['kind'], label: string, color: string | null, amount: number): WaterfallStep => {
    const start = balance
    balance += amount
    return { kind, label, color, amount, start, end: balance }
  }

  const steps: WaterfallStep[] = [
    { kind: 'balance', label: 'Before', color: null, amount: openingBalance, start: 0, end: openingBalance },
    ...ordered.map(({ tagId, amount }) => {
      const tag = tags.find(t => t.id === tagId)
      return tag ? change('tag', tag.name, tag.color, amount) : change('untagged', 'Untagged', null, amount)
    }),
  ]
  if (month.missing !== 0) steps.push(change('missing', 'Not imported', null, month.missing))
  steps.push({ kind: 'balance', label: 'After', color: null, amount: closingBalance, start: 0, end: closingBalance })

  // Rather no graph than a wrong one.
  if (balance !== closingBalance) throw new Error(`The steps of ${month.month} do not add up to the closing balance`)
  return steps
}
