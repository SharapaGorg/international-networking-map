// Runs on the client before route middleware, so the auth gate sees the token
// that SSR hydration would otherwise have blanked out. Without this, a hard
// refresh on any gated page bounces a signed-in user to /login even though
// their token is sitting in localStorage.
export default defineNuxtPlugin(() => {
  useAuthStore().hydrateFromStorage();
});
