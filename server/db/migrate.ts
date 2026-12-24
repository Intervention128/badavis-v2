// Applies database migrations. Runs as badavis_owner (owns the tables, not a superuser),
// separately from the app:
//   - locally:  pnpm db:migrate
//   - Docker:   the `migrate` service in compose.yaml, before `app` starts
//   - Tests:    test/global-setup.ts, against the test database
// It also makes sure the restricted app role exists with the password from the environment.
//
// Run directly by Node (type stripping), not bundled: only import packages, and keep the
// syntax to plain type annotations.
import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

const APP_ROLE = 'badavis_app'

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    console.error(`Missing environment variable ${name}`)
    process.exit(1)
  }
  return value
}

const ownerUrl = requireEnv('DATABASE_OWNER_URL')
const appPassword = requireEnv('DB_APP_PASSWORD')

const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} })

try {
  // format(%L) quotes the password safely; CREATE/ALTER ROLE cannot take bind parameters.
  // The attributes are only set on creation: as a non-superuser, the owner may not even
  // restate them later (e.g. NOSUPERUSER) – it can only change the password of the role it made.
  const [roleRow] = await sql<{ exists: boolean }[]>`select exists (select 1 from pg_roles where rolname = ${APP_ROLE})`
  const exists = roleRow?.exists === true
  const template = exists
    ? 'alter role %I with password %L'
    : 'create role %I with login nosuperuser nocreatedb nocreaterole noinherit nobypassrls password %L'
  const [statementRow] = await sql<{ statement: string }[]>`
    select format(${template}::text, ${APP_ROLE}::text, ${appPassword}::text) as statement`
  if (!statementRow) throw new Error('Could not build the role statement')
  await sql.unsafe(statementRow.statement)
  console.log(`${exists ? 'Updated' : 'Created'} role ${APP_ROLE}`)

  // All pending migrations run in one transaction: on failure or a sudden shutdown,
  // the database stays at the previous version.
  await migrate(drizzle({ client: sql }), {
    migrationsFolder: fileURLToPath(new URL('./migrations', import.meta.url)),
  })
  console.log('Migrations applied')
}
catch (error) {
  console.error('Migration failed:', error)
  process.exitCode = 1
}
finally {
  await sql.end()
}
