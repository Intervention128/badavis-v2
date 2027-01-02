import { expect, it } from 'vitest'
import { moveYear, sameMonthInYear } from '../app/utils/months'

it('moves the graph by a year without skipping months, until the data ends', () => {
  const start = { first: 20, selected: 25, count: 32 }
  const back = moveYear(start, -1)
  expect(back).toEqual({ first: 8, selected: 13 })
  expect(moveYear({ ...back, count: 32 }, -1)).toEqual({ first: 0, selected: 1 })
  expect(moveYear({ ...back, count: 32 }, 1)).toEqual({ first: 20, selected: 25 })
  expect(moveYear(start, 1)).toEqual({ first: 20, selected: 31 })
})

it('always keeps the selected month visible', () => {
  for (const count of [1, 11, 12, 13, 24, 32]) {
    for (let first = 0; first <= Math.max(0, count - 12); first++) {
      for (let selected = first; selected < Math.min(first + 12, count); selected++) {
        for (const by of [-1, 1] as const) {
          const result = moveYear({ first, selected, count }, by)
          expect(result.selected).toBeGreaterThanOrEqual(result.first)
          expect(result.selected).toBeLessThan(Math.min(result.first + 12, count))
        }
      }
    }
  }
})

it('moves by a year to the same month, or the closest one with data', () => {
  const months = ['2030-11', '2030-12', ...Array.from({ length: 12 }, (_, i) => `2031-${String(i + 1).padStart(2, '0')}`), '2032-01']
  expect(sameMonthInYear(months, '2031-12', -1)).toBe('2030-12')
  expect(sameMonthInYear(months, '2031-03', -1)).toBe('2030-11')
  expect(sameMonthInYear(months, '2031-03', 1)).toBe('2032-01')
})
