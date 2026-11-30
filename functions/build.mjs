// Bundles the functions source (and the shared @lsc/* workspace packages it imports) into
// lib/index.js so deployment does not depend on pnpm workspace links.
import { build } from "esbuild";

await build({
  entryPoints: ["src/index.ts"],
  outfile: "lib/index.js",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  sourcemap: true,
  external: ["firebase-admin", "firebase-functions"],
  logLevel: "info",
});
