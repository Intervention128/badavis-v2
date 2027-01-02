/** The filter of the transaction explorer, as options for api() */
export interface FilterRequest {
  method: 'GET' | 'POST'
  query: { month?: string, tag: string[] }
  body?: { search: string }
}

/** The search term travels in the body, because addresses end up in logs (server/utils/filter.ts). */
export function filterRequest(query: FilterRequest['query'], search: string): FilterRequest {
  return search.trim() ? { method: 'POST', query, body: { search } } : { method: 'GET', query }
}

/** The same as options for useApi(), which then loads again whenever the filter changes */
export function reactiveRequest(request: () => FilterRequest) {
  return {
    method: computed(() => request().method),
    query: computed(() => request().query),
    body: computed(() => request().body),
  }
}
