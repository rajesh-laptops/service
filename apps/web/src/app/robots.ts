import type { MetadataRoute } from "next";
import { SITE_URL } from "@/features/public/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/staff", "/dealer", "/api", "/login", "/forgot-password", "/invite"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
