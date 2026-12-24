import { defineHandler, getRequestHost, getRequestURL, sendRedirect, useRuntimeConfig } from 'nuxt/server'
import * as client from 'openid-client'
import { upsertUser } from '../../db/rls'
import { useDb } from '../../utils/db'
import { useLoginFlowSession, useOidcConfig } from '../../utils/oidc'

// Step 2 of the login: the identity provider sends the browser back here with a code.
// openid-client exchanges it and checks state, nonce, issuer, audience and expiry.
export default defineHandler(async (event) => {
  const { oidc } = useRuntimeConfig()

  const flow = await useLoginFlowSession(event)
  const { codeVerifier, state, nonce } = flow.data
  await flow.clear()

  try {
    if (!codeVerifier || !state || !nonce) {
      throw new Error(`No login in progress on host "${getRequestHost(event)}" (login cookie missing, expired, or set on another host name)`)
    }
    const config = await useOidcConfig()

    // Built from the configured redirect URL, not from the Host header of this request.
    const currentUrl = new URL(oidc.redirectUrl)
    currentUrl.search = getRequestURL(event).search

    const tokens = await client.authorizationCodeGrant(config, currentUrl, {
      pkceCodeVerifier: codeVerifier,
      expectedState: state,
      expectedNonce: nonce,
      idTokenExpected: true,
    })
    const claims = tokens.claims()
    if (!claims) throw new Error('No ID token claims')

    if (!tokens.refresh_token) {
      throw new Error('The identity provider sent no refresh token. Allow the scope "offline_access" for this client there (README.md, "Production setup").')
    }

    const displayName = typeof claims.name === 'string'
      ? claims.name
      : typeof claims.preferred_username === 'string' ? claims.preferred_username : undefined
    const email = typeof claims.email === 'string' ? claims.email : undefined

    const userId = await upsertUser(useDb(), { issuer: claims.iss, subject: claims.sub, displayName, email })
    await startSession(event, {
      user: { id: userId, name: displayName ?? email ?? 'Unknown user' },
      refreshToken: tokens.refresh_token,
    })
    return sendRedirect(event, '/')
  }
  catch (error) {
    // Details go to the server log only; the browser just learns that it failed.
    console.error('Login failed:', error)
    return sendRedirect(event, '/login?error=login_failed')
  }
})
