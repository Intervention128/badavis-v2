import { defineHandler, getQuery, getRequestHost, sendRedirect, useRuntimeConfig, type RequestEvent } from 'nuxt/server'
import * as client from 'openid-client'
import { useLoginFlowSession, useOidcConfig } from '../../utils/oidc'

// Step 1 of the login: send the browser to the identity provider
// (authorization code flow with PKCE, state and nonce).
export default defineHandler(async (event) => {
  try {
    return await startLogin(event)
  }
  catch (error) {
    // E.g. the identity provider cannot be reached. Details go to the server log only.
    console.error('Login failed:', error)
    return sendRedirect(event, '/login?error=login_failed')
  }
})

async function startLogin(event: RequestEvent) {
  const { oidc } = useRuntimeConfig()
  const config = await useOidcConfig()

  // The login cookie belongs to the host name it was set on, and the identity provider always
  // returns to the host of the configured redirect URL. Starting on another name for the same
  // server (127.0.0.1 instead of localhost, a second domain, ...) would lose the cookie, so
  // continue on the configured host first. Only the host is compared: behind a reverse proxy the
  // protocol seen here is http. `moved` stops a redirect loop if a proxy rewrites the Host header.
  const canonical = new URL(oidc.redirectUrl)
  if (getRequestHost(event) !== canonical.host) {
    if (getQuery(event).moved === undefined) {
      return sendRedirect(event, new URL('/auth/login?moved', canonical.origin).href)
    }
    console.warn(`Login started on host "${getRequestHost(event)}", but NUXT_OIDC_REDIRECT_URL uses "${canonical.host}". The login will fail unless both match.`)
  }

  const codeVerifier = client.randomPKCECodeVerifier()
  const state = client.randomState()
  const nonce = client.randomNonce()

  const flow = await useLoginFlowSession(event)
  await flow.update({ codeVerifier, state, nonce })

  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: oidc.redirectUrl,
    // offline_access: for the refresh token, see server/utils/session.ts
    scope: 'openid profile email offline_access',
    code_challenge: await client.calculatePKCECodeChallenge(codeVerifier),
    code_challenge_method: 'S256',
    state,
    nonce,
  })
  return sendRedirect(event, url.href)
}
