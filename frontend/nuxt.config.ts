export default defineNuxtConfig({
  compatibilityDate: "2025-07-01",
  modules: ["@pinia/nuxt"],
  css: ["~/assets/css/main.css", "maplibre-gl/dist/maplibre-gl.css"],
  runtimeConfig: {
    public: {
      apiBase: process.env.NUXT_PUBLIC_API_BASE || "http://localhost:8000",
    },
  },
  ssr: false,
  devtools: { enabled: true },
});
