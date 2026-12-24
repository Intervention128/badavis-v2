// Reading and changing tags. Every change also updates which transactions have them, in the
// same database transaction (ADR-006).
import { and, asc, count, eq, inArray, max, notExists, sql } from 'drizzle-orm'
import { MAX_TAG_NAME, MAX_TAG_PATTERN, MAX_TAG_RULES, TAG_FIELDS, type TagInput, type TagLabel, type TagOverview, type TagRule } from '../../shared/tags'
import { requireAccount } from '../db/accounts'
import { databaseErrorCode } from '../db/errors'
import type { Tx } from '../db/rls'
import { tagRules, tags, transactions, transactionTags } from '../db/schema'
import { UserError } from '../errors'
import { applyTag, checkRegexes } from './matching'

/** Checks untrusted input and returns a clean copy. */
export function parseRules(input: unknown): TagRule[] {
  if (!Array.isArray(input) || input.length === 0) throw new UserError('A tag needs at least one rule.')
  if (input.length > MAX_TAG_RULES) throw new UserError(`A tag can have at most ${MAX_TAG_RULES} rules.`)
  return input.map((rule: Partial<TagRule> | null) => {
    if (!rule || typeof rule.field !== 'string' || !Object.hasOwn(TAG_FIELDS, rule.field)) throw new UserError('A rule has an unknown field.')
    const isRegex = rule.isRegex === true
    // Spaces around plain text have no meaning, but in a regular expression they may.
    const pattern = isRegex ? parseText(rule.pattern) : parseText(rule.pattern).trim()
    if (!pattern.trim()) throw new UserError('A rule has no text to search for.')
    if (pattern.length > MAX_TAG_PATTERN) throw new UserError(`The text of a rule can have at most ${MAX_TAG_PATTERN} characters.`)
    return { field: rule.field, pattern, isRegex }
  })
}

export function parseTag(input: unknown): TagInput {
  const { name, color, rules } = (input ?? {}) as Partial<TagInput>
  const cleanName = parseText(name).trim()
  if (!cleanName) throw new UserError('Please enter a name for the tag.')
  if (cleanName.length > MAX_TAG_NAME) throw new UserError(`The name can have at most ${MAX_TAG_NAME} characters.`)
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) throw new UserError('The colour is not valid.')
  return { name: cleanName, color: color.toLowerCase(), rules: parseRules(rules) }
}

/** PostgreSQL cannot store the NUL character. */
function parseText(value: unknown): string {
  return typeof value === 'string' ? value.replaceAll('\0', '') : ''
}

/** The hierarchy, most important tag first. It decides under which tag a transaction counts (ADR-007). */
export const TAG_ORDER = [asc(tags.position), asc(tags.id)]

/** All tags of the account, most important first. */
export function listTagLabels(tx: Tx, accountId: string): Promise<TagLabel[]> {
  return tx.select({ id: tags.id, name: tags.name, color: tags.color }).from(tags)
    .where(eq(tags.accountId, accountId)).orderBy(...TAG_ORDER)
}

export async function listTags(tx: Tx, accountId: string): Promise<TagOverview> {
  const rows = await listTagLabels(tx, accountId)
  const rules = await tx.select().from(tagRules).where(eq(tagRules.accountId, accountId)).orderBy(asc(tagRules.id))
  const counts = await tx.select({ tagId: transactionTags.tagId, count: count() }).from(transactionTags)
    .where(eq(transactionTags.accountId, accountId)).groupBy(transactionTags.tagId)
  const [untagged] = await tx.select({ count: count() }).from(transactions).where(and(
    eq(transactions.accountId, accountId),
    notExists(tx.select({ one: sql`1` }).from(transactionTags).where(eq(transactionTags.transactionId, transactions.id))),
  ))

  return {
    tags: rows.map(tag => ({
      ...tag,
      rules: rules.filter(r => r.tagId === tag.id).map(({ field, pattern, isRegex }) => ({ field, pattern, isRegex })),
      transactionCount: counts.find(c => c.tagId === tag.id)?.count ?? 0,
    })),
    untaggedCount: untagged?.count ?? 0,
  }
}

/** The tags of some transactions, most important first. */
export async function tagsOfTransactions(tx: Tx, transactionIds: number[]): Promise<Map<number, TagLabel[]>> {
  const result = new Map<number, TagLabel[]>()
  if (transactionIds.length === 0) return result
  const rows = await tx
    .select({ transactionId: transactionTags.transactionId, id: tags.id, name: tags.name, color: tags.color })
    .from(transactionTags).innerJoin(tags, eq(tags.id, transactionTags.tagId))
    .where(inArray(transactionTags.transactionId, transactionIds))
    .orderBy(...TAG_ORDER)
  for (const { transactionId, ...tag } of rows) {
    result.set(transactionId, [...result.get(transactionId) ?? [], tag])
  }
  return result
}

/** Adds a tag at the end of the hierarchy. */
export async function createTag(tx: Tx, accountId: string, input: TagInput): Promise<string> {
  await requireAccount(tx, accountId, { lock: true })
  await checkRegexes(tx, input.rules)
  const [last] = await tx.select({ position: max(tags.position) }).from(tags).where(eq(tags.accountId, accountId))
  const [created] = await withNameErrors(input.name, () => tx.insert(tags)
    .values({ accountId, name: input.name, color: input.color, position: (last?.position ?? -1) + 1 })
    .returning({ id: tags.id }))
  await saveRules(tx, accountId, created!.id, input.rules)
  return created!.id
}

export async function updateTag(tx: Tx, accountId: string, tagId: string, input: TagInput): Promise<void> {
  await requireAccount(tx, accountId, { lock: true })
  await checkRegexes(tx, input.rules)
  const updated = await withNameErrors(input.name, () => tx.update(tags)
    .set({ name: input.name, color: input.color })
    .where(and(eq(tags.accountId, accountId), eq(tags.id, tagId))).returning({ id: tags.id }))
  if (updated.length === 0) throw unknownTag()
  await tx.delete(tagRules).where(and(eq(tagRules.accountId, accountId), eq(tagRules.tagId, tagId)))
  await saveRules(tx, accountId, tagId, input.rules)
}

export async function deleteTag(tx: Tx, accountId: string, tagId: string): Promise<void> {
  await requireAccount(tx, accountId, { lock: true })
  const deleted = await tx.delete(tags).where(and(eq(tags.accountId, accountId), eq(tags.id, tagId))).returning({ id: tags.id })
  if (deleted.length === 0) throw unknownTag()
}

/** Sets the hierarchy. `order` must contain every tag of the account exactly once. */
export async function reorderTags(tx: Tx, accountId: string, order: unknown): Promise<void> {
  await requireAccount(tx, accountId, { lock: true })
  const existing = await tx.select({ id: tags.id }).from(tags).where(eq(tags.accountId, accountId))
  const wanted = new Set(Array.isArray(order) ? order : [])
  if (!Array.isArray(order) || order.length !== existing.length || !existing.every(t => wanted.has(t.id))) {
    throw new UserError('The tags have changed in the meantime. Please reload the page.')
  }
  for (const [position, id] of order.entries()) {
    await tx.update(tags).set({ position }).where(and(eq(tags.accountId, accountId), eq(tags.id, id)))
  }
}

async function saveRules(tx: Tx, accountId: string, tagId: string, rules: TagRule[]): Promise<void> {
  await tx.insert(tagRules).values(rules.map(rule => ({ ...rule, accountId, tagId })))
  await applyTag(tx, accountId, tagId)
}

const unknownTag = () => new UserError('This tag does not exist anymore.', 404)

async function withNameErrors<T>(name: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  }
  catch (error) {
    if (databaseErrorCode(error) === '23505') throw new UserError(`There already is a tag called "${name}".`)
    throw error
  }
}
