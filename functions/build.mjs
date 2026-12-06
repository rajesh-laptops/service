// Bundles the functions source (and the shared @lsc/* workspace packages it imports) into
// lib/index.js so deployment does not depend on pnpm workspace links. @lsc/server is resolved by
// path (not listed in package.json) because Cloud Build runs `npm install`, which cannot read
// pnpm's "workspace:*" versions.
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

await build({
  entryPoints: ["src/index.ts"],
  outfile: "lib/index.js",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  sourcemap: true,
  minify: true,
  legalComments: "none",
  external: ["firebase-admin", "firebase-functions"],
  alias: { "@lsc/server": fileURLToPath(new URL("../packages/server/src/index.ts", import.meta.url)) },
  logLevel: "info",
});
