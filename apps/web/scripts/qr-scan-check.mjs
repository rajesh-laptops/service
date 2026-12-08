/* eslint-disable no-console -- command-line report */
/**
 * Real scan test for the QR Studio: renders a matrix of designs in headless Chrome and decodes each
 * one with jsQR (in the page), then decodes an exported PNG again in Node with a second decoder
 * path. Exits non-zero when any design does not read back its exact content.
 *   pnpm --filter web qr:scan-check
 */
import { build } from "esbuild";
import { readFileSync, mkdtempSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { chromium } from "@playwright/test";
import jsQR from "jsqr";
import { PNG } from "pngjs";

const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "qrscan-"));
await build({ entryPoints: [join(here, "qr-scan-entry.ts")], bundle: true, format: "iife", outfile: join(dir, "bundle.js"), platform: "browser", target: "es2022", logLevel: "error", alias: { "@": join(here, "../src") } });
mkdirSync(join(dir, "brand"));
copyFileSync(join(here, "../public/brand/mark.webp"), join(dir, "brand/mark.webp"));
writeFileSync(join(dir, "index.html"), `<!doctype html><meta charset="utf-8"><body><script src="/bundle.js"></script></body>`);
const types = { ".js": "text/javascript", ".html": "text/html", ".webp": "image/webp" };
const server = createServer((req, res) => {
  const p = join(dir, req.url === "/" ? "index.html" : req.url);
  let body;
  try { body = readFileSync(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": types[p.slice(p.lastIndexOf("."))] ?? "application/octet-stream" });
  res.end(body);
}).listen(0);
const port = server.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : "chrome" });
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`http://127.0.0.1:${port}/`);
const out = await page.evaluate(() => window.qrScanRun());
await browser.close();
server.close();

// Independent decode in Node of the 2400px print export
const png = PNG.sync.read(Buffer.from(out.png.split(",")[1], "base64"));
const node = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
out.results.push({ name: "node-decode:2400px-export", ok: node?.data === "https://laptoprefix.in/ravi-k" });

// Exported files: PDF rasterised by poppler (if installed), SVG rasterised by Chrome, JPG decoded.
const { execFileSync } = await import("node:child_process");
for (const f of ["png", "jpg", "svg", "pdf"]) writeFileSync(join(dir, `export.${f}`), Buffer.from(out.files[f], "base64"));
try {
  execFileSync("pdftoppm", ["-r", "100", "-png", "-singlefile", join(dir, "export.pdf"), join(dir, "pdfpage")]);
  const pg = PNG.sync.read(readFileSync(join(dir, "pdfpage.png")));
  out.results.push({ name: "export:pdf-rasterised", ok: jsQR(new Uint8ClampedArray(pg.data), pg.width, pg.height)?.data === "https://laptoprefix.in/ravi-k" });
} catch (e) {
  out.results.push({ name: "export:pdf-rasterised", ok: false, detail: String(e).slice(0, 80) });
}
{
  const b2 = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : "chrome" });
  const p2 = await b2.newPage({ viewport: { width: 900, height: 1100 } });
  await p2.setContent(`<body style="margin:0;background:#fff"><img style="width:800px;display:block" src="data:image/svg+xml;base64,${out.files.svg}"></body>`);
  await p2.waitForTimeout(300);
  const shot = PNG.sync.read(await p2.screenshot());
  await b2.close();
  out.results.push({ name: "export:svg-rendered-by-chrome", ok: jsQR(new Uint8ClampedArray(shot.data), shot.width, shot.height)?.data === "https://laptoprefix.in/ravi-k" });
}
const failed = out.results.filter((r) => !r.ok);
if (process.env.QR_DUMP) for (const r of failed) if (r.image) writeFileSync(join(process.env.QR_DUMP, `${r.name.replace(/[^a-z0-9]+/gi, "_")}.png`), Buffer.from(r.image.split(",")[1], "base64"));
for (const r of out.results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
console.log("export sizes (bytes):", out.sizes, "svg starts:", out.svgHead.slice(0, 60));
if (errors.length) console.log("page errors:", errors);
console.log(`\n${out.results.length - failed.length}/${out.results.length} designs scan correctly`);
process.exit(failed.length || errors.length ? 1 : 0);
