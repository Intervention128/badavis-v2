import type { Month } from '#shared/graphs'

/** How many transactions of a month have no tag, and their income and spending. */
export function untaggedPart(month: Pick<Month, 'groups'>) {
  const part = { untagged: 0, total: 0, income: 0, spending: 0 }
  for (const { tagId, amount, count } of month.groups) {
    part.total += count
    if (tagId !== null) continue
    part.untagged += count
    if (amount > 0) part.income += amount
    else part.spending += amount
  }
  return part
}
