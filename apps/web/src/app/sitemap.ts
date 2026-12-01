import type { MetadataRoute } from "next";
import { BRANDS_CATALOG, SERVICES_CATALOG } from "@/config/services-catalog";
import { SITE_URL } from "@/features/public/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const staticPaths = [
    "",
    "/services",
    "/refurbished",
    "/reviews",
    "/book-repair",
    "/track",
    "/about",
    "/contact",
    "/privacy",
    "/terms",
  ];
  const servicePaths = SERVICES_CATALOG.map((service) => `/services/${service.slug}`);
  const brandPaths = BRANDS_CATALOG.map((brand) => `/brands/${brand.slug}`);
  return [...staticPaths, ...servicePaths, ...brandPaths].map((path) => ({
    url: `${SITE_URL}${path}`,
    lastModified: now,
    changeFrequency: path === "" || path === "/reviews" || path === "/refurbished" ? "weekly" : "monthly",
    priority:
      path === ""
        ? 1
        : path === "/book-repair" || path === "/services"
          ? 0.9
          : path.startsWith("/services/") || path.startsWith("/brands/")
            ? 0.8
            : 0.6,
  }));
}
