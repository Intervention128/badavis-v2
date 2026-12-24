// Connects our sessions (server/utils/session.ts) to the session cookie of nuxt-auth-utils.
export default defineNitroPlugin(() => {
  // The app asks whether somebody is signed in, e.g. when a page is opened.
  sessionHooks.hook('fetch', async (_, event) => {
    if (!await isSignedIn(event)) await clearUserSession(event)
  })
  // Signing out, in whichever way
  sessionHooks.hook('clear', async ({ user, secure }) => {
    if (user && secure?.sessionId) await deleteSession(user.id, secure.sessionId)
  })
})
