import type { MetadataRoute } from "next";
import { SITE_URL } from "@/features/public/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Private portals, auth pages, APIs and one-time approval links are never indexed.
        disallow: ["/admin", "/staff", "/dealer", "/api/", "/login", "/forgot-password", "/invite", "/setup", "/approve/"],
      },
    ],
    host: SITE_URL,
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
