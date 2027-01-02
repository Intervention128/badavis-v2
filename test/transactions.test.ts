import { beforeAll, describe, expect, it } from 'vitest'
import { createTag } from '../server/tags/store'
import { listTransactions, parseFilter, sumTransactions, type TransactionFilter } from '../server/transactions/list'
import { addImport, as, createAccount, createUser } from './helpers'

let userId: string
let accountId: string
let flowers: string
let gifts: string

const list = (filter: Partial<TransactionFilter> = {}) => as(userId, tx => listTransactions(tx, accountId, { tags: [], ...filter }))
const amounts = async (filter?: Partial<TransactionFilter>) => (await list(filter)).transactions.map(t => t.amount)
const tag = (name: string, pattern: string) => as(userId, tx => createTag(tx, accountId, {
  name, color: '#aabbcc', rules: [{ field: 'purpose', pattern, isRegex: false }],
}))

beforeAll(async () => {
  userId = await createUser('lister')
  accountId = (await createAccount(userId, {
    period: ['1.1.2031', '28.2.2031'],
    opening: '100',
    closing: '85',
    rows: [
      { date: '28.2.2031', amount: '-5', purpose: 'Brot' },
      { date: '1.2.2031', amount: '-4', purpose: 'Tulpen' },
      { date: '31.1.2031', amount: '-3', purpose: 'Tulpen Geschenk' },
      { date: '31.1.2031', amount: '-2', purpose: 'Buch Geschenk' },
      { date: '1.1.2031', amount: '-1', purpose: 'Brot' },
    ],
  })).accountId
  flowers = await tag('Flowers', 'tulpen')
  gifts = await tag('Gifts', 'geschenk')
})

describe('the list of transactions', () => {
  it('has all of them, newest first, with their tags', async () => {
    const { count, hasMore, transactions } = await list()
    expect({ count, hasMore }).toEqual({ count: 5, hasMore: false })
    expect(transactions.map(t => t.bookingDate)).toEqual(['2031-02-28', '2031-02-01', '2031-01-31', '2031-01-31', '2031-01-01'])
    expect(transactions.find(t => t.amount === -300)!.tags.map(t => t.name)).toEqual(['Flowers', 'Gifts'])
  })

  it('can be limited to a month, including its first and last day', async () => {
    expect((await amounts({ month: '2031-01' })).sort()).toEqual([-100, -200, -300])
    expect(await amounts({ month: '2031-02' })).toEqual([-500, -400])
    expect(await list({ month: '2031-03' })).toEqual({ count: 0, transactions: [], hasMore: false })
  })

  it('can be filtered by tags, also by ones that are not the topmost', async () => {
    expect((await amounts({ tags: [gifts] })).sort()).toEqual([-200, -300])
    // Several tags: any of them, and each transaction once
    expect((await amounts({ tags: [flowers, gifts] })).sort()).toEqual([-200, -300, -400])
    expect(await amounts({ tags: ['untagged'] })).toEqual([-500, -100])
    expect(await amounts({ tags: ['untagged', flowers], month: '2031-02' })).toEqual([-500, -400])
    expect(await amounts({ tags: ['00000000-0000-4000-8000-000000000000'] })).toEqual([])
  })

  it('can be searched by purpose and counterparty, ignoring case and spaces', async () => {
    expect(await amounts({ search: 'TUL pen' })).toEqual([-400, -300])
    expect(await amounts({ search: 'testladen' })).toHaveLength(5)
    expect(await amounts({ search: 'tulpen', tags: [gifts] })).toEqual([-300])
    // Nothing in it has a special meaning.
    expect(await amounts({ search: 'tul%' })).toEqual([])
    expect(await amounts({ search: 't.lpen' })).toEqual([])
  })

  it('says how many more a search finds in other months', async () => {
    expect(await list({ search: 'brot', month: '2031-02' })).toMatchObject({ count: 1, inOtherMonths: 1 })
    expect(await list({ search: 'brot', month: '2031-03' })).toMatchObject({ count: 0, inOtherMonths: 2 })
    expect((await list({ search: 'brot' })).inOtherMonths).toBeUndefined()
    expect((await list({ month: '2031-02' })).inOtherMonths).toBeUndefined()
  })

  it('is not visible to other users', async () => {
    const stranger = await createUser('list-stranger')
    expect(await as(stranger, tx => listTransactions(tx, accountId, { tags: [] }))).toEqual({ count: 0, transactions: [], hasMore: false })
  })
})

describe('the sums for the graph', () => {
  const sums = async (filter: Partial<TransactionFilter> = {}) => {
    const { groups } = await as(userId, tx => sumTransactions(tx, accountId, { tags: [], ...filter }))
    return groups.map(g => [g.period, g.tagId, g.amount, g.count]).sort((a, b) => String(a) < String(b) ? -1 : 1)
  }

  it('are per day of a month, and count each transaction under its topmost tag', async () => {
    expect(await sums({ month: '2031-01' })).toEqual([
      ['2031-01-01', null, -100, 1],
      ...[['2031-01-31', flowers, -300, 1], ['2031-01-31', gifts, -200, 1]].sort((a, b) => String(a) < String(b) ? -1 : 1),
    ])
    expect(await sums({ month: '2031-02' })).toEqual([['2031-02-01', flowers, -400, 1], ['2031-02-28', null, -500, 1]])
    expect(await sums({ month: '2031-03' })).toEqual([])
  })

  it('are per month without one', async () => {
    const all = await sums()
    expect(all).toHaveLength(5)
    expect(all).toContainEqual(['2031-02', flowers, -400, 1])
  })

  it('contain the same transactions as the list, whatever the filter', async () => {
    for (const month of [undefined, '2031-01', '2031-02']) {
      for (const tags of [[], [gifts], [flowers, gifts], ['untagged'], ['untagged', flowers]]) {
        for (const search of [undefined, 'geschenk']) {
          const [groups, listed] = [await sums({ month, tags, search }), await list({ month, tags, search })]
          expect(groups.reduce((sum, g) => sum + Number(g[3]), 0)).toBe(listed.count)
          expect(groups.reduce((sum, g) => sum + Number(g[2]), 0)).toBe(listed.transactions.reduce((sum, t) => sum + t.amount, 0))
        }
      }
    }
  })

  it('are not visible to other users', async () => {
    const stranger = await createUser('sum-stranger')
    expect(await as(stranger, tx => sumTransactions(tx, accountId, { tags: [] }))).toEqual({ month: null, groups: [], tags: [] })
  })
})

it('continues where the last page ended, even after an import', async () => {
  const user = await createUser('pager')
  const rows = Array.from({ length: 120 }, (_, i) => ({ date: `${20 - Math.floor(i / 10)}.6.2031`, amount: '-1', purpose: `Nr ${i}` }))
  const { accountId } = await createAccount(user, { period: ['1.6.2031', '30.6.2031'], opening: '200', closing: '80', rows })
  const page = (after?: number) => as(user, tx => listTransactions(tx, accountId, { tags: [], after }))

  const first = await page()
  expect(first).toMatchObject({ count: 120, hasMore: true })
  await addImport(user, accountId, { period: ['1.7.2031', '31.7.2031'], opening: '80', closing: '79', rows: [{ date: '1.7.2031', amount: '-1' }] })
  const second = await page(first.transactions.at(-1)!.id)
  const third = await page(second.transactions.at(-1)!.id)
  expect([first, second, third].map(p => p.transactions.length)).toEqual([50, 50, 20])
  expect(third.hasMore).toBe(false)
  expect(new Set([first, second, third].flatMap(p => p.transactions.map(t => t.id))).size).toBe(120)
})

describe('the filter', () => {
  it('is read from the query string', () => {
    expect(parseFilter({})).toEqual({ month: undefined, tags: [], after: undefined })
    expect(parseFilter({ month: '2031-12', tag: 'untagged', after: '7' })).toEqual({ month: '2031-12', tags: ['untagged'], after: 7 })
    expect(parseFilter({}, ' Blu\0men ').search).toBe('Blumen')
    expect(parseFilter({}, '  ').search).toBeUndefined()
    expect(parseFilter({ search: 'not from the address' }).search).toBeUndefined()
    expect(parseFilter({ tag: ['untagged', flowers] }).tags).toEqual(['untagged', flowers])
  })

  it.each([{ month: '2031-13' }, { month: '0000-01' }, { month: ['2031-01', '2031-02'] }, { tag: 'x' }, { tag: ['untagged', ''] }, { after: '-1' }, { after: '9'.repeat(30) }])('refuses %o', (query) => {
    expect(() => parseFilter(query)).toThrow('not valid')
  })

  it.each([[['x']], [1], [null], ['x'.repeat(201)]])('refuses to search for %o', (search) => {
    expect(() => parseFilter({}, search)).toThrow('not valid')
  })
})
