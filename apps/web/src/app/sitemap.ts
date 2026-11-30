import type { MetadataRoute } from "next";
import { SITE_URL } from "@/features/public/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return ["", "/services", "/reviews", "/book-repair", "/track", "/about", "/contact", "/privacy", "/terms"].map((path) => ({
    url: `${SITE_URL}${path}`,
    lastModified: now,
    changeFrequency: path === "" || path === "/reviews" ? "weekly" : "monthly",
    priority: path === "" ? 1 : path === "/book-repair" ? 0.9 : 0.6,
  }));
}
