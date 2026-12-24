// Sends everyone who is not signed in to the login page.
// This is only for convenience: the real protection is on the server (server/middleware/auth.ts).
export default defineNuxtRouteMiddleware((to) => {
  const { loggedIn, error } = useUserSession()

  if (!loggedIn.value && to.path !== '/login') {
    // Still signed in, but the identity provider cannot be asked at the moment.
    return navigateTo(error.value?.status === 503 ? '/login?error=unconfirmed' : '/login')
  }
  if (loggedIn.value && to.path === '/login') {
    return navigateTo('/')
  }
})
