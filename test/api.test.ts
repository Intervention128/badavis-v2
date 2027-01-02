// Tests the real server from the outside, over HTTP: built like for production, with the test
// database and a small identity provider of its own.
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { globSync } from 'node:fs'
import { connect, createServer, type AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { sessions } from '../server/db/schema'
import { as } from './helpers'
import { startIdentityProvider, type SignInOptions } from './identity-provider'
import { postbankFile, type FileOptions } from './postbank-file'

const CLIENT = { id: 'test-client', secret: 'test-secret' }
const FOLDER = resolve('node_modules/.cache/badavis-api-test')
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

let provider: Awaited<ReturnType<typeof startIdentityProvider>>
let server: ChildProcess
let log = ''
let origin: string

beforeAll(async () => {
  await promisify(execFile)(process.execPath, ['test/build-server.ts', `${FOLDER}/build`, `${FOLDER}/output`], {
    env: { ...process.env, NODE_ENV: 'production' }, maxBuffer: 50 * 1024 * 1024,
  })

  provider = await startIdentityProvider(CLIENT)
  ;({ server, origin } = await startServer(provider.issuer))
}, 120_000)

afterAll(async () => {
  server?.kill()
  await provider?.stop()
})

async function startServer(issuer: string) {
  const port = await freePort()
  const origin = `http://localhost:${port}`
  const server = spawn(process.execPath, [`${FOLDER}/output/server/index.mjs`], {
    // Only what is listed here, so that values from .env cannot leak in.
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'production',
      PORT: String(port),
      NUXT_DATABASE_URL: process.env.TEST_DATABASE_URL,
      NUXT_APP_SECRET: 'only-for-tests-at-least-32-characters',
      NUXT_OIDC_ISSUER: issuer,
      NUXT_OIDC_CLIENT_ID: CLIENT.id,
      NUXT_OIDC_CLIENT_SECRET: CLIENT.secret,
      NUXT_OIDC_REDIRECT_URL: `${origin}/auth/callback`,
      NUXT_OIDC_ALLOW_INSECURE_REQUESTS: 'true',
    },
  })
  for (const stream of [server.stdout, server.stderr]) {
    stream?.on('data', (data) => {
      log += data
    })
  }
  await vi.waitFor(async () => expect((await fetch(`${origin}/healthz`)).status).toBe(200), { timeout: 20_000, interval: 100 })
  return { server, origin }
}

async function freePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>(done => probe.listen(0, done))
  const { port } = probe.address() as AddressInfo
  await new Promise(done => probe.close(done))
  return port
}

/** A browser as far as the server can tell: keeps cookies, but shows redirects instead of following them. */
class Browser {
  cookies = new Map<string, string>()

  async fetch(path: string, options: RequestInit = {}): Promise<Response> {
    const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ')
    const response = await fetch(new URL(path, origin), { redirect: 'manual', ...options, headers: { ...options.headers as Record<string, string>, cookie } })
    for (const line of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!
      if (value) this.cookies.set(name!, value)
      else this.cookies.delete(name!)
    }
    return response
  }

  send(method: string, path: string, body: unknown): Promise<Response> {
    return this.fetch(path, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
  }

  upload(path: string, fields: Record<string, string | FileOptions>): Promise<Response> {
    const form = new FormData()
    for (const [name, value] of Object.entries(fields)) {
      if (typeof value === 'string') form.set(name, value)
      else form.set(name, new Blob([postbankFile(value)]), 'export.csv')
    }
    return this.fetch(path, { method: 'POST', body: form })
  }

  /** Goes through the whole login and returns the answer of the callback. */
  async signIn(options: SignInOptions): Promise<Response> {
    const start = await this.fetch('/auth/login')
    return this.fetch(`/auth/callback${provider.signIn(start.headers.get('location')!, options)}`)
  }
}

async function signedIn(subject: string): Promise<Browser> {
  const browser = new Browser()
  await browser.signIn({ subject })
  return browser
}

const file: FileOptions = {
  period: ['1.7.2031', '31.7.2031'],
  opening: '100',
  closing: '70',
  rows: [{ date: '30.7.2031', amount: '-20', purpose: 'Brot' }, { date: '2.7.2031', amount: '-10', purpose: 'Tulpen' }],
}
const flowers = { name: 'Flowers', color: '#aabbcc', rules: [{ field: 'purpose', pattern: 'tulpen', isRegex: false }] }
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000'

async function createAccount(browser: Browser): Promise<string> {
  const response = await browser.upload('/api/accounts', { file, name: 'Main' })
  expect(response.status).toBe(200)
  return (await response.json()).accountId
}

/** Every route of server/api with its method, read from the file names, so that new ones are covered too. */
const routes = globSync('**/*.ts', { cwd: 'server/api' }).map((path) => {
  const [, route, method] = /^(.+)\.(get|post|put|patch|delete)\.ts$/.exec(path) ?? []
  if (!route || !method) throw new Error(`${path}: the file name must contain the method`)
  return { method: method.toUpperCase(), path: `/api/${route.replace(/\/?index$/, '')}` }
})
const withIds = (path: string, accountId: string) => path.replace('[id]', accountId).replace('[tagId]', UNKNOWN_ID)

describe('access', () => {
  it.each(routes)('$method $path needs a sign-in', async ({ method, path }) => {
    const response = await fetch(origin + withIds(path, UNKNOWN_ID), { method })
    expect(response.status).toBe(401)
  })

  it('tells anyone whether they are signed in, but nothing else', async () => {
    const response = await fetch(`${origin}/api/_auth/session`)
    expect([response.status, (await response.json()).user]).toEqual([200, undefined])
  })

  it('delivers the icons of the login page without a sign-in', async () => {
    expect((await fetch(`${origin}/_nuxt_icon/lucide.json?icons=log-in`)).status).toBe(200)
  })

  it('refuses unknown API paths too, so that new routes are protected by default', async () => {
    expect((await fetch(`${origin}/api/does-not-exist`)).status).toBe(401)
  })

  it.each(['//api/me', '/API/me', '/%61pi/me', '/api%2Fme', '/./api/me', '/x/../api/me'])('gives nothing away under the spelling %s', async (path) => {
    const response = await fetch(origin + path, { redirect: 'manual' })
    expect(await response.text()).not.toContain('accounts')
  })

  it('refuses changes requested by other sites, even on the same domain', async () => {
    const browser = await signedIn('visitor')
    const from = async (headers: Record<string, string>) => {
      const form = new FormData()
      form.set('file', new Blob([postbankFile(file)]))
      form.set('preview', 'true')
      return (await browser.fetch('/api/accounts', { method: 'POST', body: form, headers })).status
    }
    expect(await from({ 'sec-fetch-site': 'same-site' })).toBe(403)
    expect(await from({ 'sec-fetch-site': 'cross-site' })).toBe(403)
    // Browsers only send Sec-Fetch-Site over secure connections, but always an origin.
    expect(await from({ origin: 'https://other.example.com' })).toBe(403)
    expect(await from({ origin: 'null' })).toBe(403)
    expect(await from({ 'sec-fetch-site': 'same-origin', origin })).toBe(200)
    expect(await from({ origin })).toBe(200)

    await browser.fetch('/auth/logout', { method: 'POST', headers: { 'sec-fetch-site': 'cross-site' } })
    expect((await browser.fetch('/api/me')).status).toBe(200)
  })

  it('refuses a made-up session cookie', async () => {
    const browser = await signedIn('cookie-owner')
    const [name, value] = [...browser.cookies].find(([key]) => key.includes('session'))!
    browser.cookies.set(name, `${value.slice(0, -5)}AAAAA`)
    expect((await browser.fetch('/api/me')).status).toBe(401)
  })

  it.each(routes.filter(r => r.path.includes('[id]')))('$method $path neither shows nor changes the account of another user', async ({ method, path }) => {
    const owner = await signedIn(`owner ${method} ${path}`)
    const stranger = await signedIn(`stranger ${method} ${path}`)
    const id = await createAccount(owner)
    const tagId = (await (await owner.send('POST', `/api/accounts/${id}/tags`, flowers)).json()).id as string
    const state = async () => {
      const paths = [`/api/accounts/${id}`, `/api/accounts/${id}/tags`, `/api/accounts/${id}/months`]
      return Promise.all(paths.map(async p => (await owner.fetch(p)).json()))
    }
    const before = await state()

    const url = path.replace('[id]', id).replace('[tagId]', tagId)
    const response = path.endsWith('/imports')
      ? await stranger.upload(url, { file: { ...file, period: ['1.8.2031', '1.8.2031'], opening: '70', closing: '70', rows: [] } })
      : method === 'GET' ? await stranger.fetch(url) : await stranger.send(method, url, { ...flowers, ids: [tagId] })

    const text = await response.text()
    for (const secret of ['Flowers', 'Tulpen', '2031', 'DE00111122223333444455']) expect(text).not.toContain(secret)
    expect(await state()).toEqual(before)
  })
})

describe('login', () => {
  it('signs in, recognises the user next time, and signs out', async () => {
    const browser = new Browser()
    const response = await browser.signIn({ subject: 'erin', claims: { name: 'Erin', email: 'erin@test.invalid' } })
    expect([response.status, response.headers.get('location')]).toEqual([302, '/'])
    expect(await (await browser.fetch('/api/me')).json()).toEqual({ user: { displayName: 'Erin' }, accounts: [] })

    const accountId = await createAccount(browser)
    const again = await signedIn('erin')
    expect((await (await again.fetch('/api/me')).json()).accounts).toEqual([{ id: accountId, name: 'Main' }])

    await browser.fetch('/auth/logout', { method: 'POST' })
    expect((await browser.fetch('/api/me')).status).toBe(401)
  })

  it('protects the session cookie from scripts, other sites and unencrypted connections', async () => {
    const response = await new Browser().signIn({ subject: 'cookies' })
    const cookie = response.headers.getSetCookie().find(line => line.includes('session') && !line.includes('Max-Age=0'))
    for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Lax']) expect(cookie).toContain(attribute)
  })

  it('asks the identity provider with PKCE, state and nonce', async () => {
    const url = new URL((await new Browser().fetch('/auth/login')).headers.get('location')!)
    expect(url.origin).toBe(provider.issuer)
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      response_type: 'code', client_id: CLIENT.id, redirect_uri: `${origin}/auth/callback`, code_challenge_method: 'S256',
      code_challenge: expect.stringMatching(/.{43}/), state: expect.stringMatching(/.{20}/), nonce: expect.stringMatching(/.{20}/),
    })
  })

  it('continues on the configured host name, but only once', async () => {
    const other = origin.replace('localhost', '127.0.0.1')
    const response = await fetch(`${other}/auth/login`, { redirect: 'manual' })
    expect(response.headers.get('location')).toBe(`${origin}/auth/login?moved`)
    const moved = await fetch(`${other}/auth/login?moved`, { redirect: 'manual' })
    expect(moved.headers.get('location')).toContain(provider.issuer)
  })

  it('explains on the login page that it failed if the identity provider cannot be reached', async () => {
    const lonely = await startServer('http://127.0.0.1:1')
    try {
      const response = await fetch(`${lonely.origin}/auth/login`, { redirect: 'manual' })
      expect(response.headers.get('location')).toBe('/login?error=login_failed')
    }
    finally {
      lonely.server.kill()
    }
  })

  const now = Math.floor(Date.now() / 1000)
  it.each<[string, Partial<SignInOptions>, string]>([
    ['another nonce', { claims: { nonce: 'other' } }, 'nonce'],
    ['another audience', { claims: { aud: 'other' } }, 'aud'],
    ['another issuer', { claims: { iss: 'https://other.invalid' } }, 'iss'],
    ['a forged signature', { forged: true }, 'signature'],
    ['an expired token', { claims: { iat: now - 7200, exp: now - 3600 } }, 'exp'],
  ])('refuses %s', async (_, options, reason) => {
    log = ''
    const browser = new Browser()
    const response = await browser.signIn({ subject: 'mallory', ...options })
    expect(response.headers.get('location')).toBe('/login?error=login_failed')
    expect((await browser.fetch('/api/me')).status).toBe(401)
    // Refused for this reason, and not because of a mistake in the test
    expect(log).toContain(reason)
  })

  it('refuses a callback with a wrong state, without a login in progress, or used twice', async () => {
    const browser = new Browser()
    const callback = async () => provider.signIn((await browser.fetch('/auth/login')).headers.get('location')!, { subject: 'mallory' })
    const failed = async (query: string, client = browser) =>
      expect((await client.fetch(`/auth/callback${query}`)).headers.get('location')).toBe('/login?error=login_failed')

    await failed((await callback()).replace(/state=.*/, 'state=other'))
    // Someone else's callback link must not sign this browser in.
    await failed(await callback(), new Browser())

    const query = await callback()
    expect((await browser.fetch(`/auth/callback${query}`)).headers.get('location')).toBe('/')
    expect([...browser.cookies.keys()]).not.toContain('badavis-login')
    await failed(query)
  })
})

describe('session', () => {
  const status = async (browser: Browser) => (await browser.fetch('/api/me')).status
  const userId = async (browser: Browser): Promise<string> => (await (await browser.fetch('/api/_auth/session')).json()).user.id
  const setAge = (id: string, minutes: number) =>
    as(id, tx => tx.update(sessions).set({ checkedAt: sql`now() - make_interval(mins => ${minutes})` }))

  it('is confirmed by the identity provider every five minutes, not more often', async () => {
    const browser = await signedIn('staying')
    const id = await userId(browser)
    const before = provider.refreshes()
    await setAge(id, 4)
    expect([await status(browser), provider.refreshes() - before]).toEqual([200, 0])
    // Twice, because the provider replaces the token every time
    for (const count of [1, 2]) {
      await setAge(id, 5)
      expect([await status(browser), await status(browser), provider.refreshes() - before]).toEqual([200, 200, count])
    }
  })

  it('uses the refresh token only once for requests at the same time', async () => {
    const browser = await signedIn('parallel')
    await setAge(await userId(browser), 6)
    const before = provider.refreshes()
    expect(await Promise.all(Array.from({ length: 8 }, () => status(browser)))).toEqual(Array(8).fill(200))
    expect(provider.refreshes() - before).toBe(1)
  })

  it.each([
    ['the user was removed', (subject: string) => provider.remove(subject)],
    ['the user may no longer use the app', (subject: string) => provider.remove(subject, 'access_denied')],
    ['the answer is about another user', (subject: string) => provider.confuse(subject, 'someone else')],
  ])('ends for good if %s', async (reason, change) => {
    const browser = await signedIn(reason)
    const copy = new Map(browser.cookies)
    const id = await userId(browser)
    await setAge(id, 6)
    change(reason)
    expect(await status(browser)).toBe(401)
    expect([...browser.cookies.keys()]).toEqual([])
    browser.cookies = copy
    expect(await status(browser)).toBe(401)
    expect(await as(id, tx => tx.select().from(sessions))).toEqual([])
  })

  it('leads to the login page if a page is opened after the user was removed', async () => {
    const browser = await signedIn('opening')
    await setAge(await userId(browser), 6)
    provider.remove('opening')
    const response = await browser.fetch('/')
    expect([response.status, response.headers.get('location')]).toEqual([302, '/login'])
  })

  it('gives no access while the identity provider is offline, and continues afterwards', async () => {
    const browser = await signedIn('waiting')
    await setAge(await userId(browser), 6)
    provider.setOnline(false)
    try {
      const response = await browser.fetch('/api/me')
      expect([response.status, (await response.json()).message]).toEqual([503, expect.stringContaining('could not confirm')])
      expect((await browser.fetch('/')).headers.get('location')).toBe('/login?error=unconfirmed')
      expect(await (await browser.fetch('/login?error=unconfirmed')).text()).toContain('could not confirm your sign-in')
    }
    finally {
      provider.setOnline(true)
    }
    expect(await status(browser)).toBe(200)
  })

  it('cannot be continued with a copied cookie after signing out', async () => {
    for (const [method, path] of [['POST', '/auth/logout'], ['DELETE', '/api/_auth/session']] as const) {
      const browser = await signedIn('copied')
      const other = await signedIn('copied')
      const copy = new Map(browser.cookies)
      await browser.fetch(path, { method })
      browser.cookies = copy
      expect(await status(browser), path).toBe(401)
      expect(await status(other), 'another device').toBe(200)
    }
  })

  it('keeps the refresh token to itself', async () => {
    const browser = await signedIn('secretive')
    const session = await (await browser.fetch('/api/_auth/session')).json()
    expect(session).toEqual({ id: expect.any(String), user: { id: expect.any(String), name: 'secretive' } })
    const [stored] = await as(session.user.id, tx => tx.select().from(sessions))
    const [token] = provider.tokensOf('secretive')
    expect(token).toBeTruthy()
    expect(JSON.stringify(stored)).not.toContain(token)
  })

  it('does not start without a refresh token, and the log says what to do', async () => {
    log = ''
    const response = await new Browser().signIn({ subject: 'offline', withoutRefreshToken: true })
    expect(response.headers.get('location')).toBe('/login?error=login_failed')
    await vi.waitFor(() => expect(log).toContain('offline_access'))
  })

  it('removes expired sessions at the next sign-in', async () => {
    const id = await userId(await signedIn('returning'))
    await as(id, tx => tx.update(sessions).set({ createdAt: sql`now() - interval '13 hours'` }))
    await signedIn('returning')
    expect(await as(id, tx => tx.select().from(sessions))).toHaveLength(1)
  })
})

describe('import', () => {
  it('previews without creating anything, then creates the account and imports more', async () => {
    const browser = await signedIn('importing')
    const preview = await browser.upload('/api/accounts', { file, preview: 'true' })
    expect(await preview.json()).toMatchObject({ newTransactions: 2, openingBalance: 10000, closingBalance: 7000 })
    expect((await (await browser.fetch('/api/me')).json()).accounts).toEqual([])

    const id = await createAccount(browser)
    const next = { ...file, period: ['1.8.2031', '2.8.2031'] as [string, string], opening: '70', closing: '65', rows: [{ date: '1.8.2031', amount: '-5' }] }
    await browser.upload(`/api/accounts/${id}/imports`, { file: next, preview: 'true' })
    expect((await (await browser.fetch(`/api/accounts/${id}`)).json()).transactionCount).toBe(2)
    await browser.upload(`/api/accounts/${id}/imports`, { file: next })

    const account = await (await browser.fetch(`/api/accounts/${id}`)).json()
    expect(account).toMatchObject({ transactionCount: 3, account: { name: 'Main' }, imports: [{ from: '2031-08-01' }, { from: '2031-07-01' }] })
    const list = async (query = '') => (await (await browser.fetch(`/api/accounts/${id}/transactions${query}`)).json())
    expect((await list()).transactions.map((t: { amount: number }) => t.amount)).toEqual([-500, -2000, -1000])
    expect(await list('?month=2031-07&tag=untagged')).toMatchObject({ count: 2, hasMore: false })
    expect((await browser.fetch(`/api/accounts/${id}/transactions?month=july`)).status).toBe(422)
    const sums = async (query: string) => (await (await browser.fetch(`/api/accounts/${id}/sums${query}`)).json())
    expect(await sums('?month=2031-08&tag=untagged')).toEqual({ month: '2031-08', groups: [{ period: '2031-08-01', tagId: null, amount: -500, count: 1 }], tags: [] })
    expect((await sums('')).groups).toHaveLength(2)
    expect((await browser.fetch(`/api/accounts/${id}/sums?month=july`)).status).toBe(422)
    // A search is sent in the body, so that it is not logged as part of the address.
    const search = async (path: string, body: unknown) => (await browser.send('POST', `/api/accounts/${id}/${path}`, body)).json()
    expect(await search('transactions?month=2031-08', { search: 'testladen' })).toMatchObject({ count: 1, inOtherMonths: 2 })
    expect((await search('sums', { search: 'nothing like it' })).groups).toEqual([])
    expect((await browser.send('POST', `/api/accounts/${id}/transactions`, { search: 1 })).status).toBe(422)
    const { months } = await (await browser.fetch(`/api/accounts/${id}/months`)).json()
    expect(months).toMatchObject([{ month: '2031-07', closingBalance: 7000 }, { month: '2031-08', closingBalance: 6500 }])
  })

  it('does not log an error if the browser cancels a search', async () => {
    const browser = await signedIn('cancelling')
    const id = await createAccount(browser)
    log = ''
    const cookie = [...browser.cookies].map(([name, value]) => `${name}=${value}`).join('; ')
    // Announces more than it sends, then hangs up, like a browser when the next search is typed.
    const socket = connect(Number(new URL(origin).port), 'localhost')
    socket.write(`POST /api/accounts/${id}/transactions HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: 50\r\nCookie: ${cookie}\r\n\r\n{"sea`)
    await new Promise(resolve => setTimeout(resolve, 300))
    socket.destroy()
    await new Promise(resolve => setTimeout(resolve, 300))
    expect(log).toBe('')
  })

  it('explains what is wrong with an upload', async () => {
    const browser = await signedIn('uploading')
    const upload = async (fields: Parameters<Browser['upload']>[1]) => {
      const response = await browser.upload('/api/accounts', fields)
      return [response.status, (await response.json()).message]
    }
    expect(await upload({ file })).toEqual([400, expect.stringContaining('enter a name')])
    expect(await upload({ file, name: 'x'.repeat(101) })).toEqual([400, expect.stringContaining('too long')])
    expect(await upload({ file: 'text instead of a file', name: 'x' })).toEqual([400, expect.stringContaining('No file')])
    expect(await upload({ file: { ...file, closing: '71' }, name: 'x' })).toEqual([422, expect.stringContaining('do not add up')])
    expect((await browser.send('POST', '/api/accounts', {})).status).toBe(400)
  })

  it('refuses requests that are too large or do not say how large they are', async () => {
    const browser = await signedIn('large')
    const large = await browser.fetch('/api/accounts', { method: 'POST', body: new Uint8Array(MAX_UPLOAD_BYTES + 1) })
    expect(large.status).toBe(413)
    const unknown = await browser.fetch('/api/accounts', { method: 'POST', body: new Blob(['x']).stream(), duplex: 'half' } as RequestInit)
    expect(unknown.status).toBe(411)
    const json = await browser.send('POST', `/api/accounts/${UNKNOWN_ID}/tags`, { name: 'x'.repeat(300_000) })
    expect(json.status).toBe(413)
  })
})

describe('tags', () => {
  it('can be created, changed, ordered and deleted', async () => {
    const browser = await signedIn('tagging')
    const base = `/api/accounts/${await createAccount(browser)}/tags`
    const names = async () => (await (await browser.fetch(base)).json()).tags.map((t: { name: string }) => t.name)

    const first = await (await browser.send('POST', base, flowers)).json()
    const second = await (await browser.send('POST', base, { ...flowers, name: 'Second' })).json()
    await browser.send('PUT', `${base}/${first.id}`, { ...flowers, name: 'First' })
    expect(await names()).toEqual(['First', 'Second'])
    await browser.send('PUT', `${base}/order`, { ids: [second.id, first.id] })
    expect(await names()).toEqual(['Second', 'First'])
    await browser.fetch(`${base}/${second.id}`, { method: 'DELETE' })
    expect(await names()).toEqual(['First'])
  })

  it('can be previewed, with all transactions if there is no rule yet', async () => {
    const browser = await signedIn('previewing')
    const path = `/api/accounts/${await createAccount(browser)}/tags/preview`
    expect(await (await browser.send('POST', path, { rules: flowers.rules })).json()).toMatchObject({ count: 1, transactions: [{ amount: -1000 }] })
    expect(await (await browser.send('POST', path, { rules: [] })).json()).toMatchObject({ count: 2 })
  })

  it('explain what is wrong with the input', async () => {
    const browser = await signedIn('mistagging')
    const base = `/api/accounts/${await createAccount(browser)}/tags`
    for (const [method, path, body] of [
      ['POST', base, { ...flowers, name: '' }], ['POST', base, undefined], ['PUT', `${base}/order`, { ids: ['x'] }], ['POST', `${base}/preview`, { rules: 'x' }],
    ] as const) {
      const response = await browser.send(method, path, body)
      expect([response.status, (await response.json()).message], `${method} ${path}`).toEqual([422, expect.any(String)])
    }
  })
})

it.each(routes.filter(r => r.path.includes('[')))('$method $path answers 404 for ids that are invalid or unknown', async ({ method, path }) => {
  const browser = await signedIn(`lost ${method} ${path}`)
  const request = (url: string) => url.endsWith('/imports')
    ? browser.upload(url, { file })
    : method === 'GET' ? browser.fetch(url) : browser.send(method, url, { ...flowers, ids: [] })
  for (const id of ['1', 'x'.repeat(36), UNKNOWN_ID]) expect((await request(withIds(path, id))).status).toBe(404)

  if (path.includes('[tagId]')) {
    const id = await createAccount(browser)
    for (const tagId of ['1', UNKNOWN_ID]) expect((await request(path.replace('[id]', id).replace('[tagId]', tagId))).status).toBe(404)
  }
})
