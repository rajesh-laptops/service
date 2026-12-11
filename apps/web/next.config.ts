import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Customers (public pages, tracking, booking, login) are never asked for camera or microphone.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

// Signed-in work areas only: camera for the attendance selfie / job photos, microphone for voice notes.
// The browser asks only when that feature is actually used, never on login.
const ROLE_AREAS = ["/admin/:path*", "/staff/:path*", "/dealer/:path*"];
const rolePermissions = [{ key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" }];

const staticAssetCacheHeaders = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];
const STATIC_ASSET_PATHS = ["/images/:path*", "/brand/:path*", "/icons/:path*", "/intro/:path*"];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Vercel builds its own serverless output; skipping standalone avoids redundant file-tracing on Vercel deploys.
  ...(process.env.VERCEL ? {} : { output: "standalone" as const }),
  // A separate build directory lets the emulator-backed E2E build coexist with the real one.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  compress: true,
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 86_400,
    // Public photos of approved dealer laptop listings (Firebase Storage, read allowed by storage.rules).
    remotePatterns: [{ protocol: "https", hostname: "firebasestorage.googleapis.com", pathname: "/v0/b/**" }],
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts", "date-fns", "@tanstack/react-table", "radix-ui"],
  },
  // Dev only: allow hot reload and static assets when the app is opened via 127.0.0.1, localhost, or Cloud Run / AI Studio preview hosts.
  allowedDevOrigins: [
    "127.0.0.1",
    "localhost",
    "*.run.app",
    "**.run.app",
    "**.aistudio.google.com",
    "**.googleusercontent.com",
  ],
  // Shared workspace packages ship TypeScript source and are compiled by Next.
  transpilePackages: [
    "@lsc/constants",
    "@lsc/shared-types",
    "@lsc/validation",
    "@lsc/business-rules",
    "@lsc/server",
  ],
  // firebase-admin must only ever run on the server.
  serverExternalPackages: ["firebase-admin", "@google-cloud/storage"],
  async headers() {
    // Later entries override earlier ones for the same header key.
    return [
      { source: "/:path*", headers: securityHeaders },
      ...ROLE_AREAS.map((source) => ({ source, headers: rolePermissions })),
      ...STATIC_ASSET_PATHS.map((source) => ({ source, headers: staticAssetCacheHeaders })),
    ];
  },
  // The customer booking page is now "Slot" at /slot. Keep old links and search results working
  // (query strings such as ?category= and ?brand= are forwarded automatically).
  // Canonicalize www.laptoprefix.in -> https://laptoprefix.in.
  async redirects() {
    return [
      // www ↔ apex is handled ONLY in Vercel → Settings → Domains (apex primary, www redirects to it).
      // A host redirect here as well created an infinite loop when Vercel redirected the other way.
      { source: "/book-repair", destination: "/slot", permanent: true },
    ];
  },
};

export default nextConfig;
