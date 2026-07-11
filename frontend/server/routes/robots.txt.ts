// robots.txt with an absolute Sitemap URL (the spec requires a full URL, so we
// build it from the configured site origin rather than shipping a static file).
export default defineEventHandler((event) => {
  const { public: pub } = useRuntimeConfig(event);
  const siteUrl = (pub.siteUrl as string).replace(/\/$/, "");

  setHeader(event, "Content-Type", "text/plain; charset=utf-8");
  return [
    "User-agent: *",
    "Allow: /",
    "",
    `Sitemap: ${siteUrl}/sitemap.xml`,
    "",
  ].join("\n");
});
