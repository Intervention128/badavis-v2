// Database schema. Tenant = bank account (ADR-002); every table holding account data
// gets an RLS policy built with `isMemberOf()`.
//
// Changing this file? Run `pnpm db:generate` and commit the generated SQL in ./migrations.
import { sql, type SQL } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { bigint, boolean, check, date, foreignKey, index, integer, jsonb, pgPolicy, pgRole, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { TAG_FIELDS, type TagField } from '../../shared/tags'

/**
 * The role the app connects as. It is created by migrate.ts (not by a migration),
 * because its password comes from the environment.
 * It cannot bypass RLS and does not own any table.
 */
export const appRole = pgRole('badavis_app').existing()

/** The current user's id, as set per transaction by withUser() in rls.ts. NULL if none is set. */
const currentUserId = sql`app_current_user_id()`

/** RLS condition: the current user is a member of the given bank account. */
export function isMemberOf(accountId: AnyPgColumn): SQL {
  return sql`exists (select 1 from account_members m where m.account_id = ${accountId} and m.user_id = ${currentUserId})`
}

const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow()

/** A person, identified by their identity provider (ADR-001). */
export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  issuer: text().notNull(),
  subject: text().notNull(),
  displayName: text(),
  email: text(),
  createdAt: createdAt(),
}, t => [
  unique().on(t.issuer, t.subject),
  // Users are created and updated only through app_upsert_user() (see migrations).
  pgPolicy('users_select_self', { for: 'select', to: appRole, using: sql`${t.id} = ${currentUserId}` }),
]).enableRLS()

/** Who is signed in, and when the identity provider last confirmed it (server/utils/session.ts). */
export const sessions = pgTable('sessions', {
  id: uuid().primaryKey(),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** Encrypted */
  refreshToken: text().notNull(),
  checkedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  createdAt: createdAt(),
}, t => [
  index().on(t.userId),
  pgPolicy('sessions_all_self', { for: 'all', to: appRole, using: sql`${t.userId} = ${currentUserId}`, withCheck: sql`${t.userId} = ${currentUserId}` }),
]).enableRLS()

/** The tenant (ADR-002). Created only through app_create_bank_account() (see migrations). */
export const bankAccounts = pgTable('bank_accounts', {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  iban: text(),
  currency: text().notNull().default('EUR'),
  createdAt: createdAt(),
}, t => [
  pgPolicy('bank_accounts_select_member', { for: 'select', to: appRole, using: isMemberOf(t.id) }),
  pgPolicy('bank_accounts_update_member', { for: 'update', to: appRole, using: isMemberOf(t.id), withCheck: isMemberOf(t.id) }),
  pgPolicy('bank_accounts_delete_member', { for: 'delete', to: appRole, using: isMemberOf(t.id) }),
]).enableRLS()

/** Who may access which bank account. Users only ever see their own memberships. */
export const accountMembers = pgTable('account_members', {
  accountId: uuid().notNull().references(() => bankAccounts.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, t => [
  primaryKey({ columns: [t.accountId, t.userId] }),
  pgPolicy('account_members_select_self', { for: 'select', to: appRole, using: sql`${t.userId} = ${currentUserId}` }),
]).enableRLS()

/** Integer cents (ADR-004). The importer refuses amounts that JavaScript cannot represent exactly. */
const cents = () => bigint({ mode: 'number' }).notNull()

/** One imported statement: which period is known, and the bank's balances around it (ADR-003). */
export const imports = pgTable('imports', {
  id: uuid().primaryKey().defaultRandom(),
  accountId: uuid().notNull().references(() => bankAccounts.id, { onDelete: 'cascade' }),
  importedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  /** Where the data came from: the id of a translator in server/import/translators */
  source: text().notNull(),
  /** First and last day covered */
  periodFrom: date().notNull(),
  periodTo: date().notNull(),
  openingBalance: cents(),
  closingBalance: cents(),
  createdAt: createdAt(),
}, t => [
  index().on(t.accountId, t.periodFrom),
  // Target for the foreign key of transactions
  unique().on(t.accountId, t.id),
  check('imports_period_valid', sql`${t.periodFrom} <= ${t.periodTo}`),
  // No update or delete policy: the app only ever adds imports.
  pgPolicy('imports_select_member', { for: 'select', to: appRole, using: isMemberOf(t.accountId) }),
  pgPolicy('imports_insert_member', { for: 'insert', to: appRole, withCheck: sql`${isMemberOf(t.accountId)} and ${t.importedBy} = ${currentUserId}` }),
]).enableRLS()

/** Text columns are '' if the bank gave no value, so that rows can be compared directly. */
export const transactions = pgTable('transactions', {
  /** Ascending in the order of the bank's export, which is the only order within a day we know */
  id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  accountId: uuid().notNull().references(() => bankAccounts.id, { onDelete: 'cascade' }),
  importId: uuid().notNull(),
  bookingDate: date().notNull(),
  valueDate: date().notNull(),
  /** Negative = money leaves the account. The currency is that of the bank account. */
  amount: cents(),
  type: text().notNull(),
  counterparty: text().notNull(),
  counterpartyIban: text().notNull(),
  bic: text().notNull(),
  purpose: text().notNull(),
  customerReference: text().notNull(),
  mandateReference: text().notNull(),
  creditorId: text().notNull(),
  /** Further fields that only this source has */
  extra: jsonb().$type<Record<string, string>>().notNull(),
}, t => [
  index().on(t.accountId, t.bookingDate),
  // Target for the foreign key of transaction_tags
  unique().on(t.accountId, t.id),
  // Includes the account, so a transaction can never belong to another account's import
  // (foreign key checks are not subject to RLS).
  foreignKey({ columns: [t.accountId, t.importId], foreignColumns: [imports.accountId, imports.id] }).onDelete('cascade'),
  // No update or delete policy: transactions stay as the bank delivered them.
  pgPolicy('transactions_select_member', { for: 'select', to: appRole, using: isMemberOf(t.accountId) }),
  pgPolicy('transactions_insert_member', { for: 'insert', to: appRole, withCheck: isMemberOf(t.accountId) }),
]).enableRLS()

/** Tags belong to the bank account, so all members see the same (ADR-002, ADR-006). */
export const tags = pgTable('tags', {
  id: uuid().primaryKey().defaultRandom(),
  accountId: uuid().notNull().references(() => bankAccounts.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  color: text().notNull(),
  /** Hierarchy: the lowest number is the most important tag */
  position: integer().notNull(),
  createdAt: createdAt(),
}, t => [
  unique().on(t.accountId, t.id),
  unique('tags_name_unique').on(t.accountId, t.name),
  check('tags_color_valid', sql`${t.color} ~ '^#[0-9a-f]{6}$'`),
  pgPolicy('tags_select_member', { for: 'select', to: appRole, using: isMemberOf(t.accountId) }),
  pgPolicy('tags_insert_member', { for: 'insert', to: appRole, withCheck: isMemberOf(t.accountId) }),
  pgPolicy('tags_update_member', { for: 'update', to: appRole, using: isMemberOf(t.accountId), withCheck: isMemberOf(t.accountId) }),
  pgPolicy('tags_delete_member', { for: 'delete', to: appRole, using: isMemberOf(t.accountId) }),
]).enableRLS()

/** A transaction gets a tag if at least one of the tag's rules matches (ADR-006). */
export const tagRules = pgTable('tag_rules', {
  id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  accountId: uuid().notNull(),
  tagId: uuid().notNull(),
  field: text().$type<TagField>().notNull(),
  pattern: text().notNull(),
  isRegex: boolean().notNull(),
}, t => [
  index().on(t.accountId, t.tagId),
  foreignKey({ name: 'tag_rules_tag_fk', columns: [t.accountId, t.tagId], foreignColumns: [tags.accountId, tags.id] }).onDelete('cascade'),
  check('tag_rules_field_valid', sql`${t.field} in (${sql.raw(Object.keys(TAG_FIELDS).map(f => `'${f}'`).join(', '))})`),
  // A blank pattern would match everything.
  check('tag_rules_pattern_not_blank', sql`${t.pattern} ~ '\\S'`),
  // No update policy: saving a tag replaces its rules.
  pgPolicy('tag_rules_select_member', { for: 'select', to: appRole, using: isMemberOf(t.accountId) }),
  pgPolicy('tag_rules_insert_member', { for: 'insert', to: appRole, withCheck: isMemberOf(t.accountId) }),
  pgPolicy('tag_rules_delete_member', { for: 'delete', to: appRole, using: isMemberOf(t.accountId) }),
]).enableRLS()

/** Stored result of the matching. Only written by server/tags/matching.ts. */
export const transactionTags = pgTable('transaction_tags', {
  accountId: uuid().notNull(),
  transactionId: bigint({ mode: 'number' }).notNull(),
  tagId: uuid().notNull(),
}, t => [
  primaryKey({ columns: [t.transactionId, t.tagId] }),
  index().on(t.accountId, t.tagId),
  // Both include the account: a tag can never end up on another account's transaction.
  foreignKey({ name: 'transaction_tags_transaction_fk', columns: [t.accountId, t.transactionId], foreignColumns: [transactions.accountId, transactions.id] }).onDelete('cascade'),
  foreignKey({ name: 'transaction_tags_tag_fk', columns: [t.accountId, t.tagId], foreignColumns: [tags.accountId, tags.id] }).onDelete('cascade'),
  pgPolicy('transaction_tags_select_member', { for: 'select', to: appRole, using: isMemberOf(t.accountId) }),
  pgPolicy('transaction_tags_insert_member', { for: 'insert', to: appRole, withCheck: isMemberOf(t.accountId) }),
  pgPolicy('transaction_tags_delete_member', { for: 'delete', to: appRole, using: isMemberOf(t.accountId) }),
]).enableRLS()
