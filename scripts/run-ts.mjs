// Runs a TypeScript script that imports workspace packages by bundling it with esbuild first.
// Usage: node scripts/run-ts.mjs scripts/bootstrap-admin.ts [args…]
import { build } from "esbuild";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

for (const envFile of ["apps/web/.env.local", ".env.local", ".env"]) {
  const full = resolve(envFile);
  if (existsSync(full) && typeof process.loadEnvFile === "function") {
    try {
      process.loadEnvFile(full);
    } catch {
      // Ignore malformed optional local env files; explicit process.env still applies.
    }
  }
}

const [entry, ...args] = process.argv.slice(2);
if (!entry) {
  console.error("Usage: node scripts/run-ts.mjs <file.ts> [args…]");
  process.exit(1);
}
// Emit inside packages/server so external deps (firebase-admin, pdf-lib) resolve from its node_modules.
const dir = mkdtempSync(join(resolve("packages/server"), ".script-"));
const outfile = join(dir, "script.mjs");
await build({
  entryPoints: [resolve(entry)],
  outfile,
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  packages: "bundle",
  external: ["firebase-admin", "firebase-admin/*", "pdf-lib", "unpdf"],
  alias: { "@lsc/server": resolve("packages/server/src/index.ts") },
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
  logLevel: "error",
});
process.argv = [process.argv[0], entry, ...args];
try {
  await import(pathToFileURL(outfile).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
