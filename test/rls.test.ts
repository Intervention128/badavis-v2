// Proves the tenant isolation of ADR-002 against a real, migrated database.
import { randomUUID } from 'node:crypto'
import { inspect } from 'node:util'
import { sql } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { createDb, upsertUser, withUser, type Tx } from '../server/db/rls'
import { accountMembers, bankAccounts, imports, sessions, transactions, users } from '../server/db/schema'
import { createTag } from '../server/tags/store'
import { app, as, createAccount, createUser, DENIED } from './helpers'

let alice: string
let bob: string
/** Has no bank account, so nothing Carol does may affect any row. */
let carol: string
let aliceAccount: string
/** Every table, straight from the database: new ones are covered without anyone adding them here. */
let tables: { name: string, rls: boolean }[]

beforeAll(async () => {
  [alice, bob, carol] = [await createUser('alice'), await createUser('bob'), await createUser('carol')]
  const file = { period: ['1.5.2031', '1.5.2031'] as [string, string], opening: '10', closing: '9', rows: [{ date: '1.5.2031', amount: '-1' }] }
  aliceAccount = (await createAccount(alice, file, 'Alice main')).accountId
  await createAccount(bob, file, 'Bob main')
  await as(alice, tx => createTag(tx, aliceAccount, { name: 'Tag', color: '#aabbcc', rules: [{ field: 'purpose', pattern: 'einkauf', isRegex: false }] }))
  await as(alice, tx => tx.insert(sessions).values({ id: randomUUID(), userId: alice, refreshToken: 'x' }))

  tables = [...await app.execute<{ name: string, rls: boolean }>(
    sql`select relname as name, relrowsecurity as rls from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') order by 1`)]
})

/** All rows of a table that this user can see, as text */
const visibleRows = (userId: string, table: string) => as(userId, async tx =>
  [...await tx.execute<{ row: string }>(sql`select to_jsonb(t)::text as row from ${sql.identifier(table)} t`)].map(r => r.row))

describe('every table', () => {
  it('has row-level security enabled', () => {
    expect(tables.length).toBeGreaterThanOrEqual(8)
    expect(tables.filter(t => !t.rls)).toEqual([])
  })

  it('shows its rows only to the users they belong to', async () => {
    for (const { name } of tables) {
      const own = await visibleRows(alice, name)
      // Fails for a new table until beforeAll() puts something into it. Without data, this test would prove nothing.
      expect(own, `${name}: test data for Alice`).not.toEqual([])
      expect((await visibleRows(bob, name)).filter(row => own.includes(row)), `${name}: seen by Bob`).toEqual([])
      expect([...await app.execute(sql`select * from ${sql.identifier(name)}`)], `${name}: seen without a user`).toEqual([])
    }
  })

  it('cannot be changed or emptied by other users', async () => {
    // Deliberately without WHERE: as soon as a statement reads a column, the policies for reading
    // apply too and could hide a mistake in the policies for writing.
    const columns: Record<string, [string, string]> = { users: ['display_name', 'hacked'], bank_accounts: ['name', 'hacked'], sessions: ['refresh_token', 'hacked'] }
    for (const { name } of tables) {
      const [column, value] = columns[name] ?? ['account_id', aliceAccount]
      const updated = await as(carol, tx => tx.execute(sql`update ${sql.identifier(name)} set ${sql.identifier(column)} = ${value}`))
      expect(updated.count, `${name}: updated`).toBe(0)
      const deleted = await as(carol, tx => tx.execute(sql`delete from ${sql.identifier(name)}`))
      expect(deleted.count, `${name}: deleted`).toBe(0)
    }
  })
})

describe('row-level security', () => {
  it('shows users only their own user row', async () => {
    const rows = await as(alice, tx => tx.select({ id: users.id }).from(users))
    expect(rows).toEqual([{ id: alice }])
  })

  it('shows users only bank accounts they are a member of', async () => {
    const rows = await as(alice, tx => tx.select({ id: bankAccounts.id }).from(bankAccounts))
    expect(rows).toEqual([{ id: aliceAccount }])
  })

  it('does not let a user join another tenant\'s account', async () => {
    await expect(as(bob, tx => tx.insert(accountMembers).values({ accountId: aliceAccount, userId: bob }))).rejects.toMatchObject(DENIED)
  })

  it('does not let a user create accounts directly, bypassing membership', async () => {
    await expect(as(bob, tx => tx.insert(bankAccounts).values({ name: 'orphan' }))).rejects.toMatchObject(DENIED)
  })

  it('does not let members change what was imported, or memberships', async () => {
    for (const statement of [
      sql`update ${imports} set closing_balance = 0`, sql`delete from ${imports}`,
      sql`update ${transactions} set amount = 0`, sql`delete from ${transactions}`,
      sql`update ${accountMembers} set user_id = ${bob}`, sql`delete from ${accountMembers}`,
    ]) {
      expect((await as(alice, tx => tx.execute(statement))).count).toBe(0)
    }
  })

  it('does not let a user open a session for someone else', async () => {
    await expect(as(bob, tx => tx.insert(sessions).values({ id: randomUUID(), userId: alice, refreshToken: 'x' }))).rejects.toMatchObject(DENIED)
  })

  it('does not let a member record an import in someone else\'s name', async () => {
    const [record] = await as(alice, tx => tx.select().from(imports))
    await expect(as(alice, tx => tx.insert(imports).values({ ...record!, id: undefined, importedBy: bob }))).rejects.toMatchObject(DENIED)
  })

  it('forgets the current user when the transaction ends', async () => {
    // One connection only, so the second query is guaranteed to reuse the first one's connection.
    const single = createDb(process.env.TEST_DATABASE_URL!, { maxConnections: 1 })
    try {
      await withUser(single, alice, async () => {})
      expect(await single.select().from(bankAccounts)).toEqual([])
    }
    finally {
      await single.$client.end()
    }
  })
})

describe('database errors', () => {
  // They end up in the server log, where bank data and personal data have no place.
  it('contain neither the values of a failed query nor the row', async () => {
    const [record] = await as(alice, tx => tx.select().from(imports))
    const [transaction] = await as(alice, tx => tx.select().from(transactions))
    const { id: _, ...values } = transaction!
    const failures = [
      () => as(alice, tx => tx.insert(transactions).values({ ...values, purpose: 'SECRET', bookingDate: '0000-01-01' })),
      () => as(alice, tx => tx.insert(transactions).values({ ...values, purpose: 'SECRET\0' })),
      // PostgreSQL's own error lists the whole row here.
      () => as(alice, tx => tx.insert(imports).values({ ...record!, id: undefined, source: 'SECRET', periodTo: '2001-01-01' })),
      () => upsertUser(app, { issuer: 'https://test.invalid', subject: 'secret', displayName: 'SECRET\0' }),
    ]
    for (const failure of failures) {
      const error = await failure().then(() => undefined, (e: unknown) => e)
      expect(error).toMatchObject({ cause: { code: expect.stringMatching(/^2/) } })
      expect(inspect(error, { depth: 10, showHidden: true })).not.toContain('SECRET')
    }
  })
})

describe('exceptions to row-level security', () => {
  it('cannot be tricked with temporary tables, which PostgreSQL looks up first', async () => {
    const functions = await app.execute<{ name: string, config: string[] | null }>(
      sql`select proname as name, proconfig as config from pg_proc where pronamespace = 'public'::regnamespace and prosecdef`)
    expect(functions.length).toBeGreaterThan(0)
    for (const { name, config } of functions) expect(config?.join(), name).toMatch(/^search_path=pg_catalog, public, pg_temp$/)
    await expect(app.execute(sql`create temporary table users (id uuid)`)).rejects.toMatchObject(DENIED)
  })

  const claims = { issuer: 'https://test.invalid', subject: 'dora' }

  it('finds the same user at the next login, with current name and email', async () => {
    const id = await upsertUser(app, { ...claims, displayName: 'Dora', email: 'old@test.invalid' })
    expect(await upsertUser(app, { ...claims, displayName: 'Dora D.', email: 'new@test.invalid' })).toBe(id)
    expect(await as(id, tx => tx.select().from(users))).toMatchObject([{ displayName: 'Dora D.', email: 'new@test.invalid' }])
  })

  it('keeps users of different identity providers apart, even with the same subject and email', async () => {
    const id = await upsertUser(app, { ...claims, email: 'dora@test.invalid' })
    expect(await upsertUser(app, { ...claims, issuer: 'https://other.invalid', email: 'dora@test.invalid' })).not.toBe(id)
  })

  it('creates no bank account without a current user', async () => {
    await expect(app.execute(sql`select app_create_bank_account('orphan', null, 'EUR')`))
      .rejects.toMatchObject({ cause: { message: expect.stringContaining('no current user') } })
  })
})

describe('reading', () => {
  it('sees one consistent state, even if something is saved in between, and cannot write', async () => {
    const names = (tx: Tx) => tx.select({ name: bankAccounts.name }).from(bankAccounts)
    await withUser(app, carol, async (tx) => {
      const before = await names(tx)
      await createAccount(carol, { period: ['1.5.2031', '1.5.2031'], opening: '0', closing: '0', rows: [] })
      expect(await names(tx)).toEqual(before)
    }, { readOnly: true })
    expect(await as(carol, names)).toHaveLength(1)
    await expect(withUser(app, carol, tx => tx.delete(bankAccounts), { readOnly: true })).rejects.toMatchObject({ cause: { code: '25006' } })
  })
})

describe('database roles', () => {
  it('uses an app role that cannot bypass RLS and owns nothing', async () => {
    const [role] = await app.execute<{ rolsuper: boolean, rolbypassrls: boolean, owned: number }>(sql`
      select r.rolsuper, r.rolbypassrls,
        (select count(*)::int from pg_class c where c.relowner = r.oid) as owned
      from pg_roles r where r.rolname = current_user`)
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false, owned: 0 })
  })

  it('has tables owned by a role that is not a superuser', async () => {
    const owners = await app.execute<{ rolname: string, rolsuper: boolean, rolbypassrls: boolean }>(sql`
      select distinct r.rolname, r.rolsuper, r.rolbypassrls
      from pg_tables t join pg_roles r on r.rolname = t.tableowner
      where t.schemaname = 'public'`)
    expect([...owners]).toEqual([{ rolname: 'badavis_owner', rolsuper: false, rolbypassrls: false }])
  })
})
