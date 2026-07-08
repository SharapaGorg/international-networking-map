// Sitemap of the public, indexable pages. The authenticated map at "/" is
// deliberately excluded — it's marked noindex and holds no crawlable content.
const ROUTES = ["/login", "/register"];

export default defineEventHandler((event) => {
  const { public: pub } = useRuntimeConfig(event);
  const siteUrl = (pub.siteUrl as string).replace(/\/$/, "");

  const urls = ROUTES.map(
    (path) =>
      `  <url>\n    <loc>${siteUrl}${path}</loc>\n    <changefreq>monthly</changefreq>\n  </url>`,
  ).join("\n");

  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls +
    "\n</urlset>\n";

  setHeader(event, "Content-Type", "application/xml; charset=utf-8");
  return xml;
});
