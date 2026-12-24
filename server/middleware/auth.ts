import { createError, defineHandler, getRequestURL } from 'nuxt/server'

// Every /api route requires a signed-in user whom the identity provider still knows. Deny by default: new routes are protected
// without anyone having to remember it.
export default defineHandler(async (event) => {
  const { pathname } = getRequestURL(event)
  // The app asks here whether somebody is signed in (nuxt-auth-utils). "Nobody" is a fine answer.
  if (pathname.startsWith('/api/') && pathname !== '/api/_auth/session') {
    if (!await isSignedIn(event)) {
      await clearUserSession(event)
      throw createError({ status: 401, message: 'Unauthorized' })
    }
  }
})
