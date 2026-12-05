import type { MetadataRoute } from "next";
import { BRANDS_CATALOG, SERVICES_CATALOG } from "@/config/services-catalog";
import { PRODUCT_CATEGORY_SLUGS } from "@lsc/constants";
import { SITE_URL } from "@/features/public/seo";
import { loadBlogPosts } from "@/lib/public/blog";
import { loadCatalogue } from "@/lib/public/laptops";

export const dynamic = "force-dynamic";
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticPaths = [
    "",
    "/laptop-repair-karimnagar",
    "/services",
    "/laptops",
    ...Object.values(PRODUCT_CATEGORY_SLUGS).map((s) => `/laptops/${s}`),
    "/refurbished",
    "/gallery",
    "/reviews",
    "/blog",
    "/slot",
    "/track",
    "/about",
    "/contact",
    "/privacy",
    "/terms",
  ];
  const servicePaths = SERVICES_CATALOG.map((service) => `/services/${service.slug}`);
  const brandPaths = BRANDS_CATALOG.map((brand) => `/brands/${brand.slug}`);
  // Static pages carry no lastModified: a date that is always "now" teaches Google to ignore it.
  const base: MetadataRoute.Sitemap = [...staticPaths, ...servicePaths, ...brandPaths].map((path) => ({
    url: `${SITE_URL}${path}`,
    changeFrequency: path === "" || path === "/reviews" || path === "/refurbished" || path.startsWith("/laptops") || path === "/blog" ? "weekly" : "monthly",
    priority:
      path === ""
        ? 1
        : path === "/laptop-repair-karimnagar"
          ? 0.95
          : path === "/slot" || path === "/services"
          ? 0.9
          : path.startsWith("/services/") || path.startsWith("/brands/")
            ? 0.8
            : 0.6,
  }));

  // Live content: published articles and currently available laptop listings (skipped if the database is unreachable).
  const [{ posts }, first] = await Promise.all([loadBlogPosts(), loadCatalogue({ page: "1" }, null).catch(() => null)]);
  const postEntries: MetadataRoute.Sitemap = posts.map((p) => ({ url: `${SITE_URL}/blog/${p.slug}`, lastModified: new Date(p.updatedAtMs || p.publishedAtMs), changeFrequency: "monthly", priority: 0.6 }));
  const laptopEntries: MetadataRoute.Sitemap = [];
  if (first && !first.failed) {
    for (let page = 1; page <= first.result.pageCount && page <= 50; page++) {
      const r = page === 1 ? first : await loadCatalogue({ page: String(page) }, null).catch(() => null);
      if (!r || r.failed) break;
      for (const p of r.result.items) laptopEntries.push({ url: `${SITE_URL}/laptops/${p.slug}`, lastModified: p.publishedAtMs ? new Date(p.publishedAtMs) : now, changeFrequency: "weekly", priority: 0.5 });
    }
  }
  return [...base, ...postEntries, ...laptopEntries];
}
