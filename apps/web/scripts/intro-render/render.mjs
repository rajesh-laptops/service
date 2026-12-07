// Pre-renders the landing intro into MP4s:  node scripts/intro-render/render.mjs
// Requires: playwright (python or node) is NOT needed here — this script only bundles.
// Frame capture is done by capture.py (Playwright) and encoding by ffmpeg; see README.md.
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, ".out");
mkdirSync(out, { recursive: true });
await build({
  entryPoints: [join(here, "entry.ts")],
  bundle: true,
  format: "iife",
  minify: true,
  outfile: join(out, "intro.js"),
  logLevel: "warning",
});
writeFileSync(
  join(out, "index.html"),
  `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;overflow:hidden;background:radial-gradient(circle at 50% 44%,#fff 0%,#f5f7fa 70%,#e9eef6 100%)}
#stage{position:fixed;inset:0}#stage canvas{display:block;width:100%;height:100%}#labels{display:none}
</style></head><body><div id="stage"></div><div id="labels"></div><script src="intro.js"></script></body></html>`,
);
console.warn("bundle ready:", out);
