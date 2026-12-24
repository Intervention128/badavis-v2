// Runs once before all tests: empties the test database and migrates it to the current schema,
// using the same migration script as production.
import { execFileSync } from 'node:child_process'
import postgres from 'postgres'

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not set. Copy .env.development.example to .env`)
  return value
}

export default async function setup() {
  const ownerUrl = requireEnv('TEST_DATABASE_OWNER_URL')
  requireEnv('TEST_DATABASE_URL')

  // Safety net: never wipe a database that is not meant for tests.
  if (new URL(ownerUrl).pathname !== '/badavis_test') {
    throw new Error('TEST_DATABASE_OWNER_URL must point to the badavis_test database')
  }

  const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} })
  try {
    // Drops everything the owner created in this database: tables, functions, the drizzle schema.
    await sql`drop owned by current_user cascade`
  }
  finally {
    await sql.end()
  }

  execFileSync(process.execPath, ['server/db/migrate.ts'], {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_OWNER_URL: ownerUrl },
  })
}
