import { expect, it } from 'vitest'
import { timelineBars } from '../app/utils/timeline'

it('splits a period at the turn of the year', () => {
  expect(timelineBars([{ from: '2030-12-17', to: '2032-01-31' }])).toEqual([
    { index: 0, year: '2030', start: 11 + 16 / 31, end: 12 },
    { index: 0, year: '2031', start: 0, end: 12 },
    { index: 0, year: '2032', start: 0, end: 1 },
  ])
})

it('leaves no space between days that follow each other, also in a leap year', () => {
  for (const [day, next] of [['2031-02-28', '2031-03-01'], ['2032-02-28', '2032-02-29'], ['2032-02-29', '2032-03-01']] as const) {
    const [a, b] = timelineBars([{ from: day, to: day }, { from: next, to: next }])
    expect(a!.end).toBe(b!.start)
    expect(a!.end).toBeGreaterThan(a!.start)
  }
})
