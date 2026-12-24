import { defineConfig } from 'drizzle-kit'

// Only used by `pnpm db:generate`, which reads the schema and writes SQL migrations.
// It does not connect to a database.
export default defineConfig({
  dialect: 'postgresql',
  schema: './server/db/schema.ts',
  out: './server/db/migrations',
  casing: 'snake_case',
  entities: {
    roles: true,
  },
})
