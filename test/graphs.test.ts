import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Month } from '../shared/graphs'
import { untaggedPart } from '../app/utils/untagged'
import { monthTotals, waterfallSteps } from '../app/utils/waterfall'
import type { Tx } from '../server/db/rls'
import { bankAccounts } from '../server/db/schema'
import { readGraphData } from '../server/graphs/months'
import { createTag, reorderTags } from '../server/tags/store'
import { addImport, as, createAccount, createUser } from './helpers'
import type { FileOptions } from './postbank-file'

let userId: string
let accountId: string

const run = <T>(fn: (tx: Tx) => Promise<T>) => as(userId, fn)
const create = async (options: FileOptions) => {
  accountId = (await createAccount(userId, options)).accountId
}
const add = (options: FileOptions) => addImport(userId, accountId, options)
const tag = (name: string, pattern: string) => run(tx => createTag(tx, accountId, {
  name, color: '#aabbcc', rules: [{ field: 'purpose', pattern, isRegex: false }],
}))
const read = () => run(tx => readGraphData(tx, accountId))
const month = async (name: string) => (await read()).months.find(m => m.month === name)!
/** Steps as "label amount", e.g. "Clothes -8000" */
const steps = async (name: string) => {
  const { months, tags } = await read()
  return waterfallSteps(months.find(m => m.month === name)!, tags).map(s => `${s.label} ${s.amount}`)
}

const march: FileOptions = {
  period: ['1.3.2031', '31.3.2031'],
  opening: '500',
  closing: '2.360',
  rows: [
    { date: '31.3.2031', amount: '-70', purpose: 'Sonstiges' },
    { date: '20.3.2031', amount: '10', purpose: 'Flohmarkt' },
    { date: '12.3.2031', amount: '20', purpose: 'Erstattung Hose' },
    { date: '10.3.2031', amount: '-100', purpose: 'Hose Rabatt' },
    { date: '1.3.2031', amount: '2.000', purpose: 'Gehalt' },
  ],
}

beforeAll(async () => {
  userId = await createUser('grapher')
})
beforeEach(() => run(tx => tx.delete(bankAccounts)))

describe('months', () => {
  beforeEach(() => create(march))

  it('keep untagged income and spending apart', async () => {
    expect(await steps('2031-03')).toEqual(['Before 50000', 'Untagged 203000', 'Untagged -17000', 'After 236000'])
  })

  it('add up each tag, so that a refund lowers its spending', async () => {
    await tag('Clothes', 'hose')
    await tag('Salary', 'gehalt')
    expect(await steps('2031-03')).toEqual([
      'Before 50000', 'Salary 200000', 'Untagged 1000', 'Clothes -8000', 'Untagged -7000', 'After 236000',
    ])
    expect(monthTotals(await month('2031-03'))).toEqual({ income: 201000, spending: -15000 })
  })

  it('count a transaction once, under its topmost tag', async () => {
    const clothes = await tag('Clothes', 'hose')
    const discount = await tag('Discount', 'rabatt')
    expect(await steps('2031-03')).not.toContain('Discount -10000')
    await run(tx => reorderTags(tx, accountId, [discount, clothes]))
    // Now only the refund is left for "Clothes", so it counts as income.
    expect(await steps('2031-03')).toEqual(expect.arrayContaining(['Discount -10000', 'Clothes 2000']))
  })

  it('know how many transactions are untagged', async () => {
    expect(untaggedPart(await month('2031-03'))).toEqual({ untagged: 5, total: 5, income: 203000, spending: -17000 })
    await tag('Clothes', 'hose')
    await tag('Discount', 'rabatt')
    await tag('Salary', 'gehalt')
    expect(untaggedPart(await month('2031-03'))).toEqual({ untagged: 2, total: 5, income: 1000, spending: -7000 })
  })

  it('are complete if everything is imported, and separate from each other', async () => {
    await add({ period: ['1.4.2031', '30.4.2031'], opening: '2.360', closing: '2.300', rows: [{ date: '1.4.2031', amount: '-60' }] })
    expect((await read()).months).toMatchObject([
      { month: '2031-03', isComplete: true, openingBalance: 50000, closingBalance: 236000, missing: 0 },
      { month: '2031-04', isComplete: true, openingBalance: 236000, closingBalance: 230000, missing: 0, groups: [{ tagId: null, amount: -6000 }] },
    ])
  })

  it('stay complete across a short gap with matching balances', async () => {
    await add({ period: ['4.4.2031', '30.4.2031'], opening: '2.360', closing: '2.360', rows: [] })
    expect((await read()).months.map(m => [m.isComplete, m.warnings])).toEqual([[true, []], [true, []]])
  })

  it('are incomplete after a longer gap, even with matching balances', async () => {
    await add({ period: ['10.4.2031', '30.4.2031'], opening: '2.360', closing: '2.360', rows: [] })
    expect(await month('2031-04')).toMatchObject({ isComplete: false, from: '2031-04-10', to: '2031-04-30', missing: 0, warnings: [] })
    expect((await month('2031-04')).hints[0]).toContain('(9 days not imported)')
    expect((await month('2031-03')).isComplete).toBe(true)
  })

  it('show what is missing in the middle of a month', async () => {
    await add({ period: ['1.4.2031', '10.4.2031'], opening: '2.360', closing: '2.350', rows: [{ date: '5.4.2031', amount: '-10' }] })
    await add({ period: ['12.4.2031', '30.4.2031'], opening: '2.310', closing: '2.309', rows: [{ date: '15.4.2031', amount: '-1' }] })
    expect(await month('2031-04')).toMatchObject({ isComplete: false, missing: -4000, warnings: [expect.stringContaining('the balance changes by -40.00')] })
    expect(await steps('2031-04')).toEqual(['Before 236000', 'Untagged -1100', 'Not imported -4000', 'After 230900'])
  })

  it('start and end with the imported days, and include months without data', async () => {
    await add({ period: ['5.5.2031', '7.5.2031'], opening: '10', closing: '5', rows: [{ date: '6.5.2031', amount: '-5' }] })
    expect((await read()).months).toMatchObject([
      { month: '2031-03' },
      { month: '2031-04', isComplete: false, from: null, to: null, groups: [] },
      { month: '2031-05', isComplete: false, from: '2031-05-05', to: '2031-05-07', openingBalance: 1000, closingBalance: 500 },
    ])
  })

  it('are both incomplete if transactions are missing exactly between them', async () => {
    await add({ period: ['1.4.2031', '30.4.2031'], opening: '2.350', closing: '2.350', rows: [] })
    for (const { isComplete, warnings } of (await read()).months) {
      expect(isComplete).toBe(false)
      expect(warnings).toEqual([expect.stringContaining('around 2031-03-31: the balance changes by -10.00')])
    }
  })

  it('show the same messages as the import', async () => {
    const result = await add({ period: ['8.4.2031', '30.4.2031'], opening: '2.300', closing: '2.299', rows: [{ date: '9.4.2031', amount: '-1' }] })
    const april = await month('2031-04')
    expect(result.warnings).toHaveLength(1)
    expect(result.hints).toEqual(['No transactions from 2031-04-10 to 2031-04-30 (21 days). The balances add up.'])
    expect(april).toMatchObject({ warnings: result.warnings, hints: result.hints })
  })

  it('stay complete in a quiet period, with a hint', async () => {
    // March has no transactions from 2 to 9 and from 21 to 30, and seven days from 13 to 19.
    const { isComplete, warnings, hints } = await month('2031-03')
    expect({ isComplete, warnings }).toEqual({ isComplete: true, warnings: [] })
    expect(hints).toHaveLength(3)
  })

  it('say where the imported data starts and ends', async () => {
    await add({ period: ['1.4.2031', '28.4.2031'], opening: '2.360', closing: '2.360', rows: [] })
    expect(await month('2031-04')).toMatchObject({ isComplete: false, warnings: [], hints: expect.arrayContaining(['The imported data ends on 2031-04-28.']) })
  })

  it('are not visible to other users', async () => {
    const stranger = await createUser('graph-stranger')
    expect(await as(stranger, tx => readGraphData(tx, accountId))).toEqual({ months: [], periods: [], tags: [] })
  })
})

describe('periods', () => {
  const periods = async () => (await read()).periods
    .filter(p => p.kind !== 'quiet').map(p => [p.kind, p.from, p.to, p.days, p.missing])
  beforeEach(() => create(march))

  it('show missing transactions and what the balance says about them', async () => {
    await add({ period: ['4.4.2031', '30.4.2031'], opening: '2.300', closing: '2.300', rows: [] })
    expect(await periods()).toEqual([
      ['complete', '2031-03-01', '2031-03-31', 31, 0],
      ['complete', '2031-04-04', '2031-04-30', 27, 0],
      ['missing', '2031-04-01', '2031-04-03', 3, -6000],
    ])
  })

  it('show missing transactions between two days that follow each other', async () => {
    await add({ period: ['1.4.2031', '30.4.2031'], opening: '2.350', closing: '2.350', rows: [] })
    expect((await periods()).at(-1)).toEqual(['missing', '2031-03-31', '2031-04-01', 0, -1000])
  })

  it('show a longer gap with matching balances as unclear, and ignore a short one', async () => {
    await add({ period: ['7.4.2031', '30.4.2031'], opening: '2.360', closing: '2.360', rows: [] })
    expect((await periods()).at(-1)).toEqual(['unclear', '2031-04-01', '2031-04-06', 6, 0])
    await add({ period: ['3.4.2031', '30.4.2031'], opening: '2.360', closing: '2.360', rows: [] })
    expect(await periods()).toEqual([['complete', '2031-03-01', '2031-04-30', 61, 0]])
  })

  it('show when nothing happened', async () => {
    expect((await read()).periods.filter(p => p.kind === 'quiet').map(p => [p.from, p.to, p.days])).toEqual([
      ['2031-03-02', '2031-03-09', 8], ['2031-03-13', '2031-03-19', 7], ['2031-03-21', '2031-03-30', 10],
    ])
  })
})

describe('longer periods', () => {
  it('carry the balance across months, years and below zero', async () => {
    await create({
      period: ['15.11.2030', '20.2.2031'],
      opening: '10',
      closing: '-25',
      rows: [
        { date: '28.1.2031', amount: '-40' },
        { date: '31.12.2030', amount: '5' },
      ],
    })
    expect((await read()).months.map(m => [m.month, m.isComplete, m.openingBalance, m.closingBalance])).toEqual([
      ['2030-11', false, 1000, 1000],
      ['2030-12', true, 1000, 1500],
      ['2031-01', true, 1500, -2500],
      ['2031-02', false, -2500, -2500],
    ])
  })
})

it('refuses to draw steps that do not add up', () => {
  const broken: Month = { month: '2031-03', isComplete: true, from: '2031-03-01', to: '2031-03-31', openingBalance: 100, closingBalance: 90, missing: 0, groups: [{ tagId: null, amount: -9, count: 1 }], warnings: [], hints: [] }
  expect(() => waterfallSteps(broken, [])).toThrow('do not add up')
})
