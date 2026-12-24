// Imports into the real, migrated test database, as the restricted app role.
import { eq } from 'drizzle-orm'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { bankAccounts, imports, transactions } from '../server/db/schema'
import { asPreview, importStatement } from '../server/import/store'
import { addImport, as, createAccount, createUser, DENIED, NO_SUCH_REFERENCE, parse } from './helpers'
import type { FileOptions } from './postbank-file'

let userId: string
let accountId: string

const create = (options: FileOptions) => createAccount(userId, options)
const add = (options: FileOptions) => addImport(userId, accountId, options)
const amounts = async () => (await as(userId, tx =>
  tx.select({ amount: transactions.amount }).from(transactions).orderBy(transactions.bookingDate, transactions.id))).map(t => t.amount)
const importCount = () => as(userId, tx => tx.$count(imports))

// 100.00 -> 75.00, with two identical purchases on 5 May
const may: FileOptions = {
  period: ['1.5.2031', '10.5.2031'],
  opening: '100',
  closing: '75',
  rows: [
    { date: '9.5.2031', amount: '-15' },
    { date: '5.5.2031', amount: '-5' },
    { date: '5.5.2031', amount: '-5' },
  ],
}

beforeAll(async () => {
  userId = await createUser('importer')
})

beforeEach(async () => {
  await as(userId, tx => tx.delete(bankAccounts))
  accountId = (await create(may)).accountId
})

describe('import', () => {
  it('creates an account with its first transactions, keeping identical ones', async () => {
    expect(await amounts()).toEqual([-500, -500, -1500])
    const [account] = await as(userId, tx => tx.select().from(bankAccounts))
    expect(account).toMatchObject({ name: 'Test', iban: 'DE00111122223333444455', currency: 'EUR' })
  })

  it('does not create the same account twice', async () => {
    await expect(create(may)).rejects.toThrow('already have this bank account')
  })

  it('does not create the account twice on a double click', async () => {
    const other = { ...may, iban: 'DE66000000000000000000' }
    const results = await Promise.allSettled([create(other), create(other), create(other)])
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    for (const result of results.filter(r => r.status === 'rejected')) expect(String(result.reason)).toContain('already have this bank account')
  })

  it('stores more transactions than fit into one INSERT, in the order of the file', async () => {
    // -0.01, -0.02, ... -12.00; the file lists the newest first
    const cents = Array.from({ length: 1200 }, (_, i) => i + 1)
    const rows = cents.map(c => ({ date: '11.5.2031', amount: `-${Math.floor(c / 100)},${String(c % 100).padStart(2, '0')}` })).reverse()
    const result = await add({ period: ['11.5.2031', '11.5.2031'], opening: '75', closing: '-7.131', rows })
    expect(result.newTransactions).toBe(1200)
    expect((await amounts()).slice(3)).toEqual(cents.map(c => -c))
  })

  it('changes nothing when a file is imported again', async () => {
    expect(await add(may)).toMatchObject({ newTransactions: 0, knownTransactions: 3 })
    expect(await amounts()).toHaveLength(3)
    expect(await importCount()).toBe(1)
  })

  it('survives simultaneous imports of the same file', async () => {
    const next: FileOptions = { period: ['10.5.2031', '12.5.2031'], opening: '75', closing: '74', rows: [{ date: '12.5.2031', amount: '-1' }] }
    const results = await Promise.all([add(next), add(next), add(next)])
    expect(results.map(r => r.newTransactions).sort()).toEqual([0, 0, 1])
    expect(await importCount()).toBe(2)
  })

  it('only adds what is new in an overlapping file', async () => {
    const result = await add({
      period: ['5.5.2031', '12.5.2031'],
      opening: '100',
      closing: '62,5',
      rows: [
        { date: '10.5.2031', amount: '-12,5' },
        { date: '9.5.2031', amount: '-15' },
        { date: '5.5.2031', amount: '-5' },
        { date: '5.5.2031', amount: '-5' },
      ],
    })
    expect(result).toMatchObject({ newTransactions: 1, knownTransactions: 3, warnings: [], hints: [] })
    expect(await amounts()).toEqual([-500, -500, -1500, -1250])

    // The older file, exported during 10 May, is still fine afterwards.
    expect(await add(may)).toMatchObject({ newTransactions: 0 })
  })

  it('stores nothing in a preview', async () => {
    const next = parse({ period: ['11.5.2031', '12.5.2031'], opening: '75', closing: '74', rows: [{ date: '12.5.2031', amount: '-1' }] })
    const result = await as(userId, tx => asPreview(tx, inner => importStatement(inner, { userId, accountId, ...next })))
    expect(result.newTransactions).toBe(1)
    expect(await amounts()).toHaveLength(3)
    expect(await importCount()).toBe(1)
  })

  it('refuses a file in which a stored transaction was reworded', async () => {
    const [first, ...rest] = may.rows
    await expect(add({ ...may, rows: [{ ...first!, purpose: 'Einkauf.' }, ...rest] })).rejects.toThrow('contradicts earlier imports')
    expect(await amounts()).toHaveLength(3)
  })

  it('refuses a file whose opening balance contradicts earlier imports', async () => {
    await expect(add({ period: ['8.5.2031', '10.5.2031'], opening: '91', closing: '76', rows: [may.rows[0]!] }))
      .rejects.toThrow('contradicts an earlier import')
    expect(await importCount()).toBe(1)
  })

  it('warns if the bank added transactions to a day that was already imported', async () => {
    const rows = [may.rows[0]!, { date: '6.5.2031', amount: '1' }, { date: '6.5.2031', amount: '-1' }, ...may.rows.slice(1)]
    const { newTransactions, warnings } = await add({ ...may, rows })
    expect(newTransactions).toBe(2)
    expect(warnings).toEqual([expect.stringContaining('already imported: 2031-05-06')])
  })

  it('refuses a file that makes two earlier imports contradict each other', async () => {
    await add({ period: ['8.5.2031', '31.5.2031'], opening: '90', closing: '65', rows: [{ date: '20.5.2031', amount: '-10' }, may.rows[0]!] })
    // Fits the first import, but with 7.00 less from 3 May on, the second one cannot be right anymore.
    const early: FileOptions = { period: ['1.5.2031', '5.5.2031'], opening: '100', closing: '83', rows: [...may.rows.slice(1), { date: '3.5.2031', amount: '-7' }] }
    await expect(add(early)).rejects.toThrow('The balance on 2031-05-08 contradicts')
    expect(await amounts()).toHaveLength(4)
  })

  it('refuses a file in another currency', async () => {
    await expect(add({ ...may, currency: 'USD' })).rejects.toThrow('This file is in USD, but the bank account is in EUR')
  })

  it('refuses a file of another account', async () => {
    await expect(add({ ...may, iban: 'DE77000000000000000000' })).rejects.toThrow('another bank account')
  })
})

describe('gaps', () => {
  const later = (from: string, to: string, opening: string): FileOptions =>
    ({ period: [from, to], opening, closing: opening, rows: [] })

  it('ignores up to five missing days if the balance matches', async () => {
    expect(await add(later('16.5.2031', '18.5.2031', '75'))).toMatchObject({ warnings: [], hints: [] })
  })

  it('only gives a hint about more than five missing days if the balance matches', async () => {
    const { warnings, hints } = await add(later('17.5.2031', '18.5.2031', '75'))
    expect(warnings).toEqual([])
    expect(hints).toEqual([expect.stringContaining('(6 days not imported)')])
  })

  it('warns about any gap if the balance proves that something is missing', async () => {
    const { warnings } = await add(later('11.5.2031', '12.5.2031', '70'))
    expect(warnings).toEqual([expect.stringContaining('the balance changes by -5.00')])
  })

  it('also checks the gap after a backfilled period', async () => {
    const { warnings } = await add(later('20.4.2031', '22.4.2031', '40'))
    expect(warnings).toEqual([expect.stringContaining('the balance changes by 60.00')])
  })

  it('only gives a hint about quiet stretches inside a file', async () => {
    const { warnings, hints } = await add(later('11.5.2031', '16.5.2031', '75'))
    expect(warnings).toEqual([])
    expect(hints).toEqual([expect.stringContaining('No transactions from 2031-05-11 to 2031-05-16 (6 days)')])
  })
})

describe('row-level security of imports and transactions', () => {
  let stranger: string
  beforeAll(async () => {
    stranger = await createUser('import-stranger')
  })

  it('does not let other users import', async () => {
    await expect(as(stranger, tx => importStatement(tx, { userId: stranger, accountId, ...parse(may) })))
      .rejects.toThrow('does not exist')

    const [row] = await as(userId, tx => tx.select().from(transactions).limit(1))
    const { id: _, ...values } = row!
    await expect(as(stranger, tx => tx.insert(transactions).values(values))).rejects.toMatchObject(DENIED)

    const [record] = await as(userId, tx => tx.select().from(imports))
    await expect(as(stranger, tx =>
      tx.insert(imports).values({ ...record!, id: undefined, importedBy: stranger }))).rejects.toMatchObject(DENIED)
  })

  it('does not let a user attach transactions to an import of another account', async () => {
    const own = await createAccount(stranger, may)
    const [row] = await as(userId, tx => tx.select().from(transactions).limit(1))
    const { id: _, ...values } = row!
    await expect(as(stranger, tx =>
      tx.insert(transactions).values({ ...values, accountId: own.accountId }))).rejects.toMatchObject(NO_SUCH_REFERENCE)
  })

  it('deletes imports and transactions together with the account', async () => {
    await as(userId, tx => tx.delete(bankAccounts).where(eq(bankAccounts.id, accountId)))
    expect(await amounts()).toEqual([])
    expect(await importCount()).toBe(0)
  })
})
