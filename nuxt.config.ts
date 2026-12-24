// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: ['@nuxt/ui', '@nuxt/eslint', 'nuxt-auth-utils'],

  devtools: { enabled: true },

  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      // The .ico and .png are rendered from the .svg: for older browsers and for phone home screens.
      link: [
        { rel: 'icon', href: '/favicon.ico', sizes: '16x16 32x32' },
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ],
    },
  },

  css: ['~/assets/css/main.css'],

  // Dark mode only for now: the colours of the graphs are chosen for a dark background.
  colorMode: {
    preference: 'dark',
    fallback: 'dark',
  },

  // Every value here can be overridden by an environment variable at runtime,
  // e.g. oidc.clientId <- NUXT_OIDC_CLIENT_ID. Nothing secret is ever exposed to the browser:
  // only keys under `public` would be.
  runtimeConfig: {
    // Connection string for the restricted app role (never the owner role, see ADR-002).
    databaseUrl: '',
    oidc: {
      issuer: '',
      clientId: '',
      clientSecret: '',
      // Full callback URL, e.g. https://badavis.example/auth/callback.
      // Configured explicitly instead of derived from the Host header.
      redirectUrl: '',
      // Only for local development against a plain-http identity provider.
      allowInsecureRequests: false,
    },
    // Sessions are encrypted with a key derived from NUXT_APP_SECRET (at least 32 characters).
    session: {
      maxAge: 60 * 60 * 12,
      cookie: { sameSite: 'lax' },
    },
  },

  routeRules: {
    '/**': {
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'no-referrer',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
      },
    },
  },

  // Only reachable from this machine during development.
  devServer: { host: 'localhost' },
  compatibilityDate: '2026-12-01',
  telemetry: false,

  eslint: {
    config: {
      stylistic: true,
    },
  },

  // Not below /api/, where everything requires a sign-in: the login page has icons too.
  icon: { localApiEndpoint: '/_nuxt_icon' },
})
