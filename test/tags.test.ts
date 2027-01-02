// Tags in the real, migrated test database, as the restricted app role.
import { eq, sql } from 'drizzle-orm'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { TagRule } from '../shared/tags'
import type { Tx } from '../server/db/rls'
import { bankAccounts, tagRules, tags, transactions, transactionTags } from '../server/db/schema'
import { asPreview, importStatement } from '../server/import/store'
import { previewRules } from '../server/tags/matching'
import { createTag, deleteTag, listTags, parseRules, parseTag, reorderTags, tagsOfTransactions, updateTag } from '../server/tags/store'
import { listTransactions } from '../server/transactions/list'
import { addImport, app, as, createAccount, createUser, DENIED, NO_SUCH_REFERENCE, parse } from './helpers'

let userId: string
let stranger: string
let accountId: string

const run = <T>(fn: (tx: Tx) => Promise<T>) => as(userId, fn)
const contains = (pattern: string, field: TagRule['field'] = 'purpose'): TagRule => ({ field, pattern, isRegex: false })
const regex = (pattern: string, field: TagRule['field'] = 'purpose'): TagRule => ({ field, pattern, isRegex: true })
const tag = (name: string, ...rules: TagRule[]) => ({ name, color: '#aabbcc', rules })
const matches = async (...rules: TagRule[]) => (await run(tx => previewRules(tx, accountId, rules))).transactions.map(t => t.amount).sort((a, b) => b - a)
/** Tag names per amount, in the order of the hierarchy */
const tagged = () => run(async (tx) => {
  const rows = await tx.select().from(transactions).orderBy(transactions.id)
  const labels = await tagsOfTransactions(tx, rows.map(r => r.id))
  return Object.fromEntries(rows.map(r => [r.amount, (labels.get(r.id) ?? []).map(t => t.name)]))
})

const first = {
  period: ['1.6.2031', '3.6.2031'] as [string, string],
  opening: '100',
  closing: '94',
  rows: [
    { date: '3.6.2031', amount: '-3', party: 'BÄCKEREI ÖZ', purpose: 'Brot 100% Dinkel' },
    { date: '2.6.2031', amount: '-2', party: 'Zahldienst', purpose: 'Ihr Einkauf bei Blu menhaus Tulpe', cells: { 5: 'DE12 3400 0001' } },
    { date: '1.6.2031', amount: '-1', party: 'Blumenhaus Tulpe', purpose: 'Rechnung 42' },
  ],
}

beforeAll(async () => {
  userId = await createUser('tagger')
  stranger = await createUser('tag-stranger')
})

beforeEach(async () => {
  await run(tx => tx.delete(bankAccounts))
  accountId = (await createAccount(userId, first)).accountId
})

describe('matching', () => {
  it('ignores case and spaces in plain text, on both sides', async () => {
    expect(await matches(contains('blumenhaus'))).toEqual([-200])
    expect(await matches(contains('BLUMEN haus tulpe'))).toEqual([-200])
    expect(await matches(contains('bäckerei öz', 'counterparty'))).toEqual([-300])
    expect(await matches(contains('DE123400', 'counterparty_iban'))).toEqual([-200])
  })

  it('can look at purpose and counterparty at once, but at each on its own', async () => {
    const either = 'purpose_or_counterparty'
    expect(await matches(contains('blumenhaus tulpe', either))).toEqual([-100, -200])
    expect(await matches(contains('bäckerei', either), contains('rechnung', either))).toEqual([-100, -300])
    expect(await matches(regex('^(rechnung|zahldienst)', either))).toEqual([-100, -200])
    // Not in either of them, only across both
    expect(await matches(contains('dinkelbäckerei', either))).toEqual([])
    expect(await matches(contains('bäckereiözbrot', either))).toEqual([])
    expect(await matches(contains('DE123400', either))).toEqual([])
  })

  it('finds the same as a search, so that a search can become a tag', async () => {
    for (const search of ['tulpe', 'BLUMEN haus', '100%', 'zahldienst', 'DE123400', '.*']) {
      const found = await run(tx => listTransactions(tx, accountId, { tags: [], search }))
      expect(found.transactions.map(t => t.amount).sort((a, b) => b - a), search).toEqual(await matches(contains(search, 'purpose_or_counterparty')))
    }
  })

  it('takes special characters literally in plain text', async () => {
    expect(await matches(contains('100%'))).toEqual([-300])
    expect(await matches(contains('%'))).toEqual([-300])
    expect(await matches(contains('.*'))).toEqual([])
    expect(await matches(contains('_'))).toEqual([])
  })

  it('matches regular expressions against the original text, ignoring case', async () => {
    expect(await matches(regex('^rechnung \\d+$'))).toEqual([-100])
    expect(await matches(regex('blumenhaus'))).toEqual([])
    expect(await matches(regex('blu\\s*menhaus'))).toEqual([-200])
  })

  it('needs only one rule to match, across fields, and counts a transaction once', async () => {
    const rules = [contains('tulpe'), contains('tulpe', 'counterparty'), contains('einkauf')]
    expect(await matches(...rules)).toEqual([-100, -200])
    expect((await run(tx => previewRules(tx, accountId, rules))).count).toBe(2)
  })

  it('explains invalid regular expressions, even without transactions to match', async () => {
    await expect(matches(regex('('))).rejects.toThrow('not valid')
    await expect(run(tx => createTag(tx, accountId, tag('Broken', contains('x'), regex('[a'))))).rejects.toThrow('not valid')
  })

  it('stops regular expressions that take too long', async () => {
    await addImport(userId, accountId, { period: ['4.6.2031', '4.6.2031'], opening: '94', closing: '93', rows: [{ date: '4.6.2031', amount: '-1', purpose: 'a'.repeat(299) }] })
    // Something repeated never has an odd length, but finding that out takes ages.
    await expect(matches(regex('^(.+)(.+)(.+)(.+)\\1\\2\\3\\4$'))).rejects.toThrow('takes too long')
  }, 10_000)

  it('previews all transactions without rules, with every field a rule can use', async () => {
    const preview = await run(tx => previewRules(tx, accountId, []))
    expect(preview.count).toBe(3)
    expect(preview.transactions.map(t => t.amount)).toEqual([-300, -200, -100])
    expect(preview.transactions[1]).toMatchObject({
      counterparty: 'Zahldienst', purpose: 'Ihr Einkauf bei Blu menhaus Tulpe', counterpartyIban: 'DE12 3400 0001',
    })
    expect(await as(stranger, tx => previewRules(tx, accountId, []))).toEqual({ count: 0, transactions: [] })
  })

  it('previews at most ten transactions, newest first, but counts all', async () => {
    const rows = Array.from({ length: 12 }, () => ({ date: '4.6.2031', amount: '-1', purpose: 'Blumenhaus' }))
    await addImport(userId, accountId, { period: ['4.6.2031', '4.6.2031'], opening: '94', closing: '82', rows })
    const preview = await run(tx => previewRules(tx, accountId, [contains('blumenhaus')]))
    expect(preview.count).toBe(13)
    expect(preview.transactions).toHaveLength(10)
    expect(preview.transactions.every(t => t.bookingDate === '2031-06-04')).toBe(true)
  })
})

describe('tags', () => {
  it('are applied to existing transactions; one can have several, in the order of the hierarchy', async () => {
    await run(tx => createTag(tx, accountId, tag('Flowers', contains('tulpe'), contains('tulpe', 'counterparty'))))
    const shopping = await run(tx => createTag(tx, accountId, tag('Shopping', contains('einkauf'))))
    expect(await tagged()).toEqual({ [-100]: ['Flowers'], [-200]: ['Flowers', 'Shopping'], [-300]: [] })

    const overview = await run(tx => listTags(tx, accountId))
    expect(overview.tags.map(t => [t.name, t.transactionCount])).toEqual([['Flowers', 2], ['Shopping', 1]])
    expect(overview.untaggedCount).toBe(1)

    await run(tx => reorderTags(tx, accountId, [shopping, overview.tags[0]!.id]))
    expect((await tagged())[-200]).toEqual(['Shopping', 'Flowers'])
  })

  it('find the same when saved as in the preview, for every field', async () => {
    for (const [name, rule] of Object.entries({
      A: contains('tulpe', 'purpose_or_counterparty'),
      B: regex('^(rechnung|zahldienst)', 'purpose_or_counterparty'),
      C: contains('tulpe', 'counterparty'),
      D: contains('tulpe'),
      E: contains('DE1234', 'counterparty_iban'),
    })) {
      await run(tx => createTag(tx, accountId, tag(name, rule)))
      const saved = Object.entries(await tagged()).filter(([, names]) => names.includes(name)).map(([amount]) => Number(amount))
      expect(saved.sort((a, b) => b - a), name).toEqual(await matches(rule))
    }
  })

  it('are applied to new imports', async () => {
    await run(tx => createTag(tx, accountId, tag('Flowers', contains('blumen'))))
    const next = parse({ period: ['4.6.2031', '4.6.2031'], opening: '94', closing: '90', rows: [{ date: '4.6.2031', amount: '-4', purpose: 'Blumen' }] })
    await run(tx => asPreview(tx, inner => importStatement(inner, { userId, accountId, ...next })))
    expect((await run(tx => listTags(tx, accountId))).tags[0]!.transactionCount).toBe(1)
    await run(tx => importStatement(tx, { userId, accountId, ...next }))
    expect((await tagged())[-400]).toEqual(['Flowers'])
  })

  it('are applied again when their rules change', async () => {
    const id = await run(tx => createTag(tx, accountId, tag('Flowers', contains('tulpe'))))
    await run(tx => updateTag(tx, accountId, id, { ...tag('Bread', contains('brot')), color: '#000000' }))
    expect(await tagged()).toEqual({ [-100]: [], [-200]: [], [-300]: ['Bread'] })
    expect((await run(tx => listTags(tx, accountId))).tags).toMatchObject([{ name: 'Bread', color: '#000000', rules: [contains('brot')] }])
  })

  it('are not missed by an import that runs at the same moment', async () => {
    const id = await run(tx => createTag(tx, accountId, tag('Flowers', contains('tulpe'))))
    let update: Promise<void> | undefined
    await run(async (tx) => {
      await importStatement(tx, { userId, accountId, ...parse({ period: ['4.6.2031', '4.6.2031'], opening: '94', closing: '90', rows: [{ date: '4.6.2031', amount: '-4', purpose: 'Rosen' }] }) })
      // The import is not finished yet, so the change has to wait for it.
      update = run(inner => updateTag(inner, accountId, id, tag('Flowers', contains('rosen'))))
      await Promise.race([update, new Promise(resolve => setTimeout(resolve, 300))])
    })
    await update
    expect((await tagged())[-400]).toEqual(['Flowers'])
  })

  it('can be deleted at the same moment as an import', async () => {
    const id = await run(tx => createTag(tx, accountId, tag('Flowers', contains('blumen'))))
    let importing: Promise<unknown> | undefined
    await run(async (tx) => {
      await deleteTag(tx, accountId, id)
      importing = addImport(userId, accountId, { period: ['4.6.2031', '4.6.2031'], opening: '94', closing: '90', rows: [{ date: '4.6.2031', amount: '-4', purpose: 'Blumen' }] })
      importing.catch(() => {}) // checked below
      await Promise.race([importing, new Promise(resolve => setTimeout(resolve, 300))])
    })
    await expect(importing).resolves.toMatchObject({ newTransactions: 1 })
  })

  it('can be deleted without touching transactions', async () => {
    const id = await run(tx => createTag(tx, accountId, tag('Flowers', contains('tulpe'))))
    await run(tx => deleteTag(tx, accountId, id))
    expect(await tagged()).toEqual({ [-100]: [], [-200]: [], [-300]: [] })
  })

  it('need unique names', async () => {
    await run(tx => createTag(tx, accountId, tag('Flowers', contains('a'))))
    await expect(run(tx => createTag(tx, accountId, tag('Flowers', contains('b'))))).rejects.toThrow('already is a tag')
  })

  it('refuse an outdated or invalid order', async () => {
    const a = await run(tx => createTag(tx, accountId, tag('A', contains('a'))))
    const b = await run(tx => createTag(tx, accountId, tag('B', contains('b'))))
    for (const order of [[a], [a, a], [a, b, b], 'x', undefined]) {
      await expect(run(tx => reorderTags(tx, accountId, order))).rejects.toThrow('changed in the meantime')
    }
  })
})

describe('validation', () => {
  it('cleans valid input', () => {
    expect(parseTag({ name: ' A ', color: '#AABBCC', rules: [{ field: 'purpose', pattern: ' x ' }], extra: 1 }))
      .toEqual({ name: 'A', color: '#aabbcc', rules: [contains('x')] })
  })

  const valid = { name: 'A', color: '#aabbcc', rules: [contains('x')] }

  it.each([
    ['nothing at all', undefined, 'enter a name'],
    ['a blank name', { ...valid, name: ' ' }, 'enter a name'],
    ['a name over 50 characters', { ...valid, name: 'A'.repeat(51) }, 'at most 50 characters'],
    ['a colour that is not #rrggbb', { ...valid, color: 'red' }, 'colour is not valid'],
    ['no rules', { ...valid, rules: [] }, 'at least one rule'],
  ])('refuses a tag with %s', (_, input, message) => {
    expect(() => parseTag(input)).toThrow(message)
  })

  it.each([
    ['that are not a list', 'x', 'at least one rule'],
    ['that are not objects', [null], 'unknown field'],
    ['for a field that cannot be searched', [{ ...contains('x'), field: 'amount' }], 'unknown field'],
    ['for a built-in property instead of a field', [{ ...contains('x'), field: 'toString' }], 'unknown field'],
    ['with blank text', [contains('  ')], 'no text'],
    ['with a blank regular expression', [regex(' ')], 'no text'],
    ['with text over 200 characters', [contains('x'.repeat(201))], 'at most 200 characters'],
    ['if there are more than 20', Array.from({ length: 21 }, () => contains('x')), 'at most 20 rules'],
  ])('refuses rules %s', (_, input, message) => {
    expect(() => parseRules(input)).toThrow(message)
  })
})

describe('row-level security of tags', () => {
  it('hides tags, rules and matches from other users', async () => {
    await run(tx => createTag(tx, accountId, tag('Flowers', contains('tulpe'))))
    for (const table of [tags, tagRules, transactionTags]) {
      expect(await run(tx => tx.select().from(table))).toHaveLength(1)
      expect(await app.select().from(table)).toEqual([])
      expect(await as(stranger, tx => tx.select().from(table))).toEqual([])
      expect(await as(stranger, tx => tx.delete(table).where(eq(table.accountId, accountId)).returning())).toEqual([])
    }
    expect(await as(stranger, tx => tx.update(tags).set({ name: 'x' }).returning())).toEqual([])
    expect(await as(stranger, tx => previewRules(tx, accountId, [contains('tulpe')]))).toEqual({ count: 0, transactions: [] })
    expect((await run(tx => listTags(tx, accountId))).tags).toMatchObject([{ name: 'Flowers', transactionCount: 1 }])
  })

  it('does not let other users write into the account', async () => {
    const tagId = await run(tx => createTag(tx, accountId, tag('Flowers', contains('tulpe'))))
    const [transaction] = await run(tx => tx.select({ id: transactions.id }).from(transactions).limit(1))
    await expect(as(stranger, tx => createTag(tx, accountId, tag('X', contains('x'))))).rejects.toThrow('does not exist')
    await expect(as(stranger, tx => tx.insert(tags).values({ accountId, name: 'X', color: '#aabbcc', position: 9 }))).rejects.toMatchObject(DENIED)
    await expect(as(stranger, tx => tx.insert(tagRules).values({ ...contains('x'), accountId, tagId }))).rejects.toMatchObject(DENIED)
    await expect(as(stranger, tx => tx.insert(transactionTags).values({ accountId, tagId, transactionId: transaction!.id }))).rejects.toMatchObject(DENIED)
  })

  it('does not let a user put own tags on foreign transactions', async () => {
    const own = await createAccount(stranger, { ...first, iban: 'DE55000000000000000000' })
    const tagId = await as(stranger, tx => createTag(tx, own.accountId, tag('Mine', contains('tulpe'))))
    const [foreign] = await run(tx => tx.select({ id: transactions.id }).from(transactions).limit(1))
    await expect(as(stranger, tx =>
      tx.insert(transactionTags).values({ accountId: own.accountId, tagId, transactionId: foreign!.id }))).rejects.toMatchObject(NO_SUCH_REFERENCE)
    await as(stranger, tx => tx.delete(bankAccounts).where(sql`true`))
  })
})
