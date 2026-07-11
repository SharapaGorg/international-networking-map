export default defineNuxtRouteMiddleware(() => {
  // The auth token lives in localStorage, so it only exists on the client.
  // During SSR we can't know whether the visitor is signed in — deciding here
  // would bounce every authenticated user to /login on a hard refresh. Let the
  // server render the shell and enforce the gate once we're in the browser.
  if (import.meta.server) return;

  const auth = useAuthStore();
  if (!auth.isAuthenticated) {
    return navigateTo("/login");
  }
});
