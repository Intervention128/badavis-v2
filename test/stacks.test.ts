import { describe, expect, it } from 'vitest'
import { daysOfMonth, monthsOfYear, tagStacks } from '../app/utils/stacks'

describe('the periods of the graph', () => {
  it('are all days of a month, and know which are imported', () => {
    const days = daysOfMonth('2032-02', [
      { kind: 'complete', from: '2031-12-01', to: '2032-02-10' },
      { kind: 'quiet', from: '2032-02-02', to: '2032-02-09' },
      { kind: 'missing', from: '2032-02-11', to: '2032-02-27' },
      { kind: 'complete', from: '2032-02-28', to: '2032-02-28' },
    ])
    expect(days).toHaveLength(29)
    expect(days.filter(d => d.imported === 'all').map(d => d.period.slice(-2))).toEqual(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '28'])
  })

  it('are all months of a year, also those without data', () => {
    const months = monthsOfYear('2031', [
      { month: '2030-12', isComplete: true, from: '2030-12-01' },
      { month: '2031-01', isComplete: true, from: '2031-01-01' },
      { month: '2031-02', isComplete: false, from: null },
      { month: '2031-03', isComplete: false, from: '2031-03-05' },
    ])
    expect(months.map(m => m.imported)).toEqual(['all', 'none', 'part', ...Array(9).fill('none')])
    expect(months.at(-1)!.period).toBe('2031-12')
  })
})

it('stacks tags in the order of the hierarchy, and untagged income and spending apart at the end', () => {
  const tags = ['b', 'a', 'unused'].map(id => ({ id, name: id.toUpperCase(), color: '#aabbcc' }))
  const stacks = tagStacks(['2031-01', '2031-02'], [
    { period: '2031-02', tagId: null, amount: -5, count: 1 },
    { period: '2031-02', tagId: null, amount: 7, count: 1 },
    { period: '2031-01', tagId: 'a', amount: -3, count: 2 },
    { period: '2031-02', tagId: 'b', amount: 0, count: 2 },
  ], tags)
  expect(stacks.map(s => [s.label, s.amounts])).toEqual([
    ['B', [null, 0]], ['A', [-3, null]], ['Untagged', [null, 7]], ['Untagged', [null, -5]],
  ])
})
