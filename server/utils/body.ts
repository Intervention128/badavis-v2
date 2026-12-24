import { createError, readBody, type RequestEvent } from 'nuxt/server'

/** The largest valid request (a tag with 20 long rules, or the order of many tags) is far smaller. */
const MAX_JSON_BYTES = 256 * 1024

/** Reads a JSON body. What it contains still has to be checked. */
export function readJson(event: RequestEvent): Promise<unknown> {
  checkSize(event, MAX_JSON_BYTES)
  return readBody(event)
}

/** Refuses a request before its body is read into memory. */
export function checkSize(event: RequestEvent, maxBytes: number): void {
  const size = event.req.headers.get('content-length')
  if (size === null) throw createError({ status: 411, message: 'The size of the request is missing' })
  if (Number(size) > maxBytes) {
    throw createError({ status: 413, message: `Too large (at most ${Math.floor(maxBytes / 1024)} KB)` })
  }
}
