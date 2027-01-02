import { createError, readBody, type RequestEvent } from 'nuxt/server'

/** The largest valid request (a tag with 20 long rules, or the order of many tags) is far smaller. */
const MAX_JSON_BYTES = 256 * 1024

/** Reads a JSON body. What it contains still has to be checked. */
export async function readJson(event: RequestEvent): Promise<unknown> {
  checkSize(event, MAX_JSON_BYTES)
  try {
    return await readBody(event)
  }
  catch (error) {
    // The browser cancels a search when the next one is typed. Nobody reads this answer, but
    // without it, the log would show an error of the server.
    if (isConnectionReset(error)) throw createError({ status: 400, message: 'The request was cancelled' })
    throw error
  }
}

function isConnectionReset(error: unknown): boolean {
  const { code, cause } = error as { code?: unknown, cause?: { code?: unknown } }
  return code === 'ECONNRESET' || cause?.code === 'ECONNRESET'
}

/** Refuses a request before its body is read into memory. */
export function checkSize(event: RequestEvent, maxBytes: number): void {
  const size = event.req.headers.get('content-length')
  if (size === null) throw createError({ status: 411, message: 'The size of the request is missing' })
  if (Number(size) > maxBytes) {
    throw createError({ status: 413, message: `Too large (at most ${Math.floor(maxBytes / 1024)} KB)` })
  }
}
