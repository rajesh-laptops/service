import type { MetadataRoute } from "next";

/** Installable PWA manifest. Offline caching (service worker) is added with the customer portal. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Laptop Service Center",
    short_name: "LSC Admin",
    description: "Laptop repair management for service centers and dealers.",
    start_url: "/admin/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f8fafc",
    theme_color: "#101828",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
