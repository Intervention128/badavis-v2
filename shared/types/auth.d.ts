// Shape of the encrypted session cookie (nuxt-auth-utils).
// Keep it small: only what is needed to identify the user, never financial data.
declare module '#auth-utils' {
  interface User {
    /** users.id in our database */
    id: string
    name: string
  }
  /** Never sent to the app */
  interface SecureSessionData {
    /** sessions.id in our database */
    sessionId: string
  }
}

export {}
