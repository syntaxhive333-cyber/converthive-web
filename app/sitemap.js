import { LANDING_PAGES, SITE_URL } from "../lib/seo.js";

export default function sitemap() {
  const staticPages = [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/app`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/api-docs`, changeFrequency: "monthly", priority: 0.6 },
  ];
  const landingPages = LANDING_PAGES.map((page) => ({
    url: `${SITE_URL}/${page.slug}`,
    changeFrequency: "monthly",
    priority: 0.9,
  }));
  return [...staticPages, ...landingPages];
}
