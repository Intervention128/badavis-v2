/** $fetch for our API. In components that load data, use useApi() instead. */
export const api = $fetch.create({ onResponseError: noticeSessionEnd })

/**
 * Sessions end after a while (nuxt.config.ts), or if the identity provider no longer confirms them
 * (server/utils/session.ts), also while a page is open. Says so, but does not
 * leave the page: something may have been typed that is not saved yet.
 */
export function noticeSessionEnd({ response }: { response: { status: number } }) {
  if (import.meta.server || response.status !== 401) return
  useToast().add({
    id: 'session-ended',
    title: 'Your session has ended',
    description: 'Sign in again in a new tab, then come back and repeat the last step.',
    color: 'warning',
    icon: 'i-lucide-log-in',
    duration: 0,
    actions: [{ label: 'Sign in', to: '/auth/login', external: true, target: '_blank', color: 'neutral', variant: 'outline' }],
  })
}
