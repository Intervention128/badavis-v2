import { useRuntimeConfig, useSession, type SessionEvent } from 'nuxt/server'
import * as client from 'openid-client'

let configPromise: Promise<client.Configuration> | undefined

/** The identity provider's configuration, fetched once from its discovery document (ADR-001). */
export function useOidcConfig(): Promise<client.Configuration> {
  if (!configPromise) {
    const { oidc } = useRuntimeConfig()
    if (!oidc.issuer || !oidc.clientId || !oidc.clientSecret || !oidc.redirectUrl) {
      throw new Error('OIDC is not configured: set NUXT_OIDC_ISSUER, NUXT_OIDC_CLIENT_ID, NUXT_OIDC_CLIENT_SECRET and NUXT_OIDC_REDIRECT_URL')
    }
    // By default, openid-client trusts the connection to the identity provider and does not check
    // the signature of the ID token. We do (requirement 2.1).
    const execute = [client.enableNonRepudiationChecks]
    if (oidc.allowInsecureRequests) execute.push(client.allowInsecureRequests)
    configPromise = client.discovery(new URL(oidc.issuer), oidc.clientId, oidc.clientSecret, undefined, { execute, timeout: 10 })
    // Don't cache a failure (e.g. the IdP was briefly unreachable).
    configPromise.catch(() => {
      configPromise = undefined
    })
  }
  return configPromise
}

interface LoginFlow {
  codeVerifier: string
  state: string
  nonce: string
}

/**
 * Short-lived encrypted cookie that carries PKCE verifier, state and nonce from
 * /auth/login to /auth/callback. Separate from the user session.
 */
export function useLoginFlowSession(event: SessionEvent) {
  // Encrypted with a key Nuxt derives from NUXT_APP_SECRET for this cookie name.
  return useSession<Partial<LoginFlow>>(event, {
    name: 'badavis-login',
    maxAge: 60 * 10,
    cookie: { sameSite: 'lax', httpOnly: true, secure: !import.meta.dev, path: '/auth' },
  })
}
