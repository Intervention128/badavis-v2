import { describe, expect, it } from 'vitest'
import { formatCount, formatDate, formatMoney, formatMonth, formatShare } from '../app/utils/format'

describe('display', () => {
  it('formats cents and dates', () => {
    expect(formatMoney(-123456, 'EUR')).toBe('-€1,234.56')
    expect(formatMoney(5, 'EUR')).toBe('€0.05')
    expect(formatDate('2031-04-01')).toBe('1 Apr 2031')
  })

  it('formats large amounts exactly', () => {
    // As a floating-point number, this would end in .92.
    expect(formatMoney(Number.MAX_SAFE_INTEGER, 'EUR')).toBe('€90,071,992,547,409.91')
  })

  it('formats counts', () => {
    expect([0, 1, 2].map(n => formatCount(n, 'transaction'))).toEqual(['0 transactions', '1 transaction', '2 transactions'])
  })

  it('formats shares, and never rounds to all or nothing', () => {
    expect(formatShare(0, 7)).toBe('0%')
    expect(formatShare(1, 3)).toBe('33.3%')
    expect(formatShare(7, 7)).toBe('100%')
    expect(formatShare(1, 5000)).toBe('<0.1%')
    expect(formatShare(4999, 5000)).toBe('>99.9%')
  })

  it('formats months', () => {
    expect(formatMonth('2031-04')).toBe('April 2031')
    expect(formatMonth('2031-04', 'short')).toBe('Apr')
  })
})
