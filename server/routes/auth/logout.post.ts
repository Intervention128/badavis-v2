import { defineHandler } from 'nuxt/server'

// Ends the BADAVIS session, also in the database (server/plugins/session.ts). The session at the identity provider is left alone.
export default defineHandler(async (event) => {
  await clearUserSession(event)
  return { ok: true }
})
