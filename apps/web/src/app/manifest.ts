import type { MetadataRoute } from "next";

/**
 * Installable app manifest ("Add to Home screen" / "Install app" on Android and desktop Chrome).
 * Opens at /login, which sends a signed-in admin, staff member or dealer straight to their own portal.
 * No offline service worker: repair, payment and stock data must always be live.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Rajesh Laptop Repairs",
    short_name: "Rajesh Laptops",
    description: "Laptop repair bookings, tracking and shop management for Rajesh Laptop Repairs, Karimnagar.",
    start_url: "/login?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f8fafc",
    theme_color: "#0f172a",
    lang: "en-IN",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Book a Slot", short_name: "Slot", url: "/slot", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Track Repair", short_name: "Track", url: "/track", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Staff Dashboard", short_name: "Staff", url: "/staff/dashboard", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Admin Dashboard", short_name: "Admin", url: "/admin/dashboard", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
