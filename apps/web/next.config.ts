import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // A separate build directory lets the emulator-backed E2E build coexist with the real one.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  // Dev only: allow hot reload when the app is opened via 127.0.0.1 as well as localhost.
  allowedDevOrigins: ["127.0.0.1"],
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
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
