import { createError, defineHandler, getRequestHost, useRuntimeConfig, type RequestEvent } from 'nuxt/server'

// Only our own pages may change anything. The session cookie alone does not ensure that: browsers
// also send it with requests from other apps on the same domain (other.example.com).
export default defineHandler((event) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(event.req.method) && !isFromOwnPage(event)) {
    throw createError({ status: 403, message: 'Requests from other sites are not allowed' })
  }
})

function isFromOwnPage(event: RequestEvent): boolean {
  const site = event.req.headers.get('sec-fetch-site')
  if (site) return site === 'same-origin'
  // Without encryption, browsers leave that header out, but they always name the origin.
  // Neither of them: not a browser, so there is no cookie to abuse.
  const origin = event.req.headers.get('origin')
  if (!origin) return true
  if (!URL.canParse(origin)) return false
  const { host } = new URL(origin)
  // Behind a reverse proxy, the Host header may be an internal name.
  return host === getRequestHost(event) || host === new URL(useRuntimeConfig().oidc.redirectUrl).host
}
