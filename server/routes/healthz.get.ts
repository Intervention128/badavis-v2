import { sql } from 'drizzle-orm'
import { defineHandler } from 'nuxt/server'
import { useDb } from '../utils/db'

// Container health check: the app runs and can reach the database. Reveals nothing else.
export default defineHandler(async () => {
  await useDb().execute(sql`select 1`)
  return 'ok'
})
