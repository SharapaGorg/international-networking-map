export default defineNuxtConfig({
  compatibilityDate: "2025-07-01",
  modules: ["@pinia/nuxt"],
  css: ["~/assets/css/main.css", "maplibre-gl/dist/maplibre-gl.css"],

  // Server-side rendering: the HTML shell, auth pages and meta are rendered on
  // the server for SEO and fast first paint. The WebGL map (MapCanvas.client)
  // and all authenticated data loading stay client-only — see the middleware and
  // loadCountryFeatures() guards.
  ssr: true,

  runtimeConfig: {
    public: {
      apiBase: process.env.NUXT_PUBLIC_API_BASE || "http://localhost:8000",
      // Absolute origin of the deployed frontend — used for canonical URLs,
      // og:url and the sitemap. Override in production via NUXT_PUBLIC_SITE_URL.
      siteUrl: process.env.NUXT_PUBLIC_SITE_URL || "http://localhost:3000",
    },
  },

  app: {
    head: {
      htmlAttrs: { lang: "ru" },
      meta: [
        { charset: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
        { name: "theme-color", content: "#070a10" },
        { name: "format-detection", content: "telephone=no" },
      ],
      link: [
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      ],
    },
  },

  devtools: { enabled: true },
});
