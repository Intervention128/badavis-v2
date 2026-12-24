// A minimal OpenID Connect provider for tests. It skips its own login page: signIn() returns what
// the browser would bring back to the app.
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

const newKey = () => generateKeyPairSync('rsa', { modulusLength: 2048 })
const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

export interface SignInOptions {
  subject: string
  /** Replaces claims of the ID token, to make it invalid */
  claims?: Record<string, unknown>
  /** Signs the ID token with a key the provider does not publish */
  forged?: boolean
  /** The client may not have refresh tokens */
  withoutRefreshToken?: boolean
}

export async function startIdentityProvider(client: { id: string, secret: string }) {
  const key = newKey()
  /** Valid refresh tokens. Each works once, like at most providers. */
  const refreshTokens = new Map<string, SignInOptions>()
  const removed = new Map<string, string>()
  let isOnline = true
  let refreshes = 0
  const pending = new Map<string, SignInOptions & { challenge: string, nonce: string, redirectUri: string }>()

  function issueTokens(login: SignInOptions, nonce?: string) {
    const now = Math.floor(Date.now() / 1000)
    const claims = { iss: issuer, aud: client.id, sub: login.subject, name: login.subject, nonce, iat: now, exp: now + 300, ...login.claims }
    const content = `${base64url({ alg: 'RS256', kid: 'test' })}.${base64url(claims)}`
    const signature = sign('sha256', Buffer.from(content), (login.forged ? newKey() : key).privateKey).toString('base64url')
    const tokens = { access_token: 'unused', token_type: 'Bearer', id_token: `${content}.${signature}` }
    if (login.withoutRefreshToken) return tokens
    const refreshToken = randomUUID()
    refreshTokens.set(refreshToken, { subject: login.subject })
    return { ...tokens, refresh_token: refreshToken }
  }

  const server = createServer(async (request, response) => {
    const send = (body: unknown, status = 200) =>
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))

    if (!isOnline) return request.socket.destroy()
    if (request.url === '/.well-known/openid-configuration') {
      return send({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/keys`,
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        code_challenge_methods_supported: ['S256'],
      })
    }
    if (request.url === '/keys') {
      return send({ keys: [{ ...key.publicKey.export({ format: 'jwk' }), kid: 'test', alg: 'RS256', use: 'sig' }] })
    }
    if (request.url === '/token' && request.method === 'POST') {
      let body = ''
      for await (const chunk of request) body += chunk
      const form = new URLSearchParams(body)
      const isClientValid = form.get('client_id') === client.id && form.get('client_secret') === client.secret
      if (form.get('grant_type') === 'refresh_token') {
        refreshes++
        const token = form.get('refresh_token') ?? ''
        const session = refreshTokens.get(token)
        refreshTokens.delete(token)
        const reason = removed.get(session?.subject ?? '')
        if (!isClientValid || !session || reason) return send({ error: reason ?? 'invalid_grant' }, 400)
        return send(issueTokens(session))
      }
      const login = pending.get(form.get('code') ?? '')
      pending.delete(form.get('code') ?? '') // a code works only once
      const isPkceValid = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url') === login?.challenge
      if (!login || !isPkceValid || !isClientValid || form.get('redirect_uri') !== login.redirectUri) {
        return send({ error: 'invalid_grant' }, 400)
      }
      return send(issueTokens(login, login.nonce))
    }
    send({ error: 'not_found' }, 404)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  return {
    issuer,
    /** `authorizationUrl`: where the app sent the browser. Returns the query string for the app's callback. */
    signIn(authorizationUrl: string, options: SignInOptions): string {
      const query = new URL(authorizationUrl).searchParams
      const code = randomUUID()
      pending.set(code, {
        ...options,
        challenge: query.get('code_challenge') ?? '',
        nonce: query.get('nonce') ?? '',
        redirectUri: query.get('redirect_uri') ?? '',
      })
      return `?${new URLSearchParams({ code, state: query.get('state') ?? '' })}`
    },
    /** Refuses to renew the sessions of this user from now on. */
    remove: (subject: string, reason = 'invalid_grant') => removed.set(subject, reason),
    setOnline(online: boolean) {
      isOnline = online
    },
    /** How often a refresh token was used so far */
    refreshes: () => refreshes,
    /** Makes all refresh tokens of one user answer for another one. */
    confuse(subject: string, other: string) {
      for (const session of refreshTokens.values()) if (session.subject === subject) session.subject = other
    },
    /** Valid refresh tokens of this user */
    tokensOf: (subject: string) => [...refreshTokens].filter(([, s]) => s.subject === subject).map(([token]) => token),
    stop: () => new Promise(resolve => server.close(resolve)),
  }
}
