// Zero trust (ADR-001): being signed in is not taken for granted for the whole session. Every five
// minutes, the identity provider has to renew our refresh token, or the session ends.
//
// The cookie only names the session. The refresh token is kept in the database, because most
// providers replace it with every use: requests sent at the same time would each bring the old one
// in their cookie, and providers take a token used twice for a stolen one.
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import { eq, lt, sql } from 'drizzle-orm'
import { createError, deriveSecret, useRuntimeConfig, type RequestEvent } from 'nuxt/server'
import * as client from 'openid-client'
import { withUser } from '../db/rls'
import { sessions, users } from '../db/schema'

const CHECK_INTERVAL = sql`interval '5 minutes'`

/**
 * invalid_grant: the user was removed or locked, or the token has expired or was revoked.
 * access_denied: the user may no longer use this app (e.g. PocketID, after a change of groups).
 */
const REFUSALS = ['invalid_grant', 'access_denied']

interface NewSession {
  user: { id: string, name: string }
  refreshToken: string
}

/** Signs the user in, after the identity provider has confirmed who it is. */
export async function startSession(event: RequestEvent, { user, refreshToken }: NewSession): Promise<void> {
  await clearUserSession(event) // somebody may have been signed in here before
  const { session } = useRuntimeConfig()
  const id = randomUUID()
  const encrypted = await encrypt(refreshToken, id)
  await withUser(useDb(), user.id, async (tx) => {
    // Left over from cookies that have expired
    await tx.delete(sessions).where(lt(sessions.createdAt, sql`now() - make_interval(secs => ${session.maxAge})`))
    await tx.insert(sessions).values({ id, userId: user.id, refreshToken: encrypted })
  })
  await replaceUserSession(event, { user, secure: { sessionId: id } })
}

/** Deletes the session, so that a copy of the cookie is worthless too. */
export async function deleteSession(userId: string, sessionId: string): Promise<void> {
  await withUser(useDb(), userId, tx => tx.delete(sessions).where(eq(sessions.id, sessionId)))
}

const running = new Map<string, Promise<boolean>>()

/**
 * Whether somebody is signed in and the identity provider still agrees. Answers 503 if it is due to
 * be asked but does not reply: without its word, nobody gets in.
 */
export async function isSignedIn(event: RequestEvent): Promise<boolean> {
  const { user, secure } = await getUserSession(event)
  if (!user || !secure?.sessionId) return false
  const { sessionId } = secure

  // Requests at the same time share one check, so that the refresh token is used only once.
  // That works because the app runs as a single process.
  let check = running.get(sessionId)
  if (!check) {
    check = checkSession(user.id, sessionId).finally(() => running.delete(sessionId))
    running.set(sessionId, check)
  }
  return check
}

async function checkSession(userId: string, sessionId: string): Promise<boolean> {
  const [session] = await withUser(useDb(), userId, tx => tx
    .select({
      refreshToken: sessions.refreshToken,
      isDue: sql<boolean>`${sessions.checkedAt} <= now() - ${CHECK_INTERVAL}`,
      subject: users.subject,
    })
    .from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, sessionId)), { readOnly: true })
  if (!session) return false
  if (!session.isDue) return true

  const oldToken = await decrypt(session.refreshToken, sessionId)
  const newToken = await renew(oldToken, session.subject)
  if (!newToken) {
    await deleteSession(userId, sessionId)
    return false
  }
  const encrypted = await encrypt(newToken, sessionId)
  const updated = await withUser(useDb(), userId, tx => tx
    .update(sessions).set({ refreshToken: encrypted, checkedAt: sql`now()` })
    .where(eq(sessions.id, sessionId)).returning({ id: sessions.id }))
  return updated.length > 0 // otherwise, the user has signed out in the meantime
}

/** The next refresh token, or undefined if the identity provider refuses. */
async function renew(refreshToken: string, subject: string): Promise<string | undefined> {
  try {
    const tokens = await client.refreshTokenGrant(await useOidcConfig(), refreshToken)
    const claims = tokens.claims()
    if (claims && claims.sub !== subject) {
      console.error('Session ended: the identity provider answered for another user')
      return undefined
    }
    return tokens.refresh_token ?? refreshToken // not every provider replaces it
  }
  catch (error) {
    if (error instanceof client.ResponseBodyError && REFUSALS.includes(error.error)) return undefined
    console.error('Checking a session failed:', error)
    throw createError({ status: 503, message: 'The identity provider could not confirm your sign-in. Please try again later.' })
  }
}

// Encrypted, so that a copy of the database (a backup, for example) does not contain usable tokens.
// The session id is part of the check: a token does not work in the row of another session.
const encryptionKey = async () => Buffer.from(await deriveSecret('badavis:refresh-token'), 'hex')

async function encrypt(text: string, sessionId: string): Promise<string> {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', await encryptionKey(), iv).setAAD(Buffer.from(sessionId))
  const content = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), content]).toString('base64')
}

async function decrypt(encrypted: string, sessionId: string): Promise<string> {
  const data = Buffer.from(encrypted, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', await encryptionKey(), data.subarray(0, 12), { authTagLength: 16 })
    .setAAD(Buffer.from(sessionId)).setAuthTag(data.subarray(12, 28))
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')
}
