import { createError, getRouterParam, type RequestEvent } from 'nuxt/server'

/** The `id` of the route. Whether the user may see that account is decided by RLS. */
export function requireAccountId(event: RequestEvent): string {
  return requireUuid(event, 'id', 'This bank account does not exist.')
}

export function requireTagId(event: RequestEvent): string {
  return requireUuid(event, 'tagId', 'This tag does not exist anymore.')
}

function requireUuid(event: RequestEvent, param: string, message: string): string {
  const id = getRouterParam(event, param) ?? ''
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    throw createError({ status: 404, message })
  }
  return id
}
