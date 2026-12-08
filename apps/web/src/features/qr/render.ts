"use client";

/**
 * Browser-side QR rendering for the QR Studio and profile cards.
 *  - qr-code-styling draws dots/corners/gradients/logo
 *  - the logo is pre-composed (shape, background, padding) on a canvas
 *  - frames (border, badge, ticket) are composed around the code here, for PNG/JPG and SVG alike
 *  - every render can be decoded with jsQR to prove it still scans
 */
import type { QrStyle } from "@lsc/validation";

export type QrExportFormat = "png" | "jpg" | "svg" | "pdf";

/* --------------------------------- colours -------------------------------- */

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrastRatio(a: string, b: string) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

export interface QrWarning {
  level: "error" | "warn";
  message: string;
}

/** Design checks that keep a code scannable (run before rendering; shown in the studio). */
export function designWarnings(style: QrStyle): QrWarning[] {
  const out: QrWarning[] = [];
  const bg = style.transparent ? "#FFFFFF" : style.bg;
  for (const c of [style.fg, style.fg2, style.cornerColor].filter(Boolean) as string[]) {
    const r = contrastRatio(c, bg);
    if (r < 3) out.push({ level: "error", message: `Colour ${c} is too close to the background (contrast ${r.toFixed(1)}:1). Use a darker colour.` });
    else if (luminance(c) > luminance(bg)) out.push({ level: "warn", message: "Light code on a dark background: some phone cameras can't read inverted codes." });
  }
  if (style.transparent) out.push({ level: "warn", message: "Transparent background: print or place it on a light, plain surface." });
  if (style.quietZone < 2) out.push({ level: "warn", message: "Very small margin: keep at least 2 so cameras find the code." });
  if (style.logo.src && style.logo.size > 0.3) out.push({ level: "warn", message: "Large logo: the code is set to the highest error correction (H) automatically, but keep the logo under 30%." });
  return out;
}

/** With a logo the code always uses the highest error correction so the covered dots can be recovered. */
export const effectiveEcc = (style: QrStyle) => (style.logo.src ? "H" : style.ecc);

/* ---------------------------------- logo ---------------------------------- */

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Logo could not be loaded"));
    img.src = src;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Logo on its own shaped background with padding, as a PNG data URL for qr-code-styling. */
export async function composeLogo(style: QrStyle): Promise<string | null> {
  const { src, shape, bg, padding } = style.logo;
  if (!src) return null;
  const img = await loadImage(src);
  const S = 512;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const ctx = c.getContext("2d")!;
  const pad = Math.round((padding / 100) * S * 2);
  const path = () => {
    if (shape === "circle") {
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
    } else if (shape === "rounded") roundRect(ctx, 0, 0, S, S, S * 0.22);
    else {
      ctx.beginPath();
      ctx.rect(0, 0, S, S);
    }
  };
  if (shape !== "none") {
    path();
    ctx.save();
    ctx.clip();
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, S, S);
    }
  }
  const inner = S - pad * 2;
  const scale = Math.min(inner / img.width, inner / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
  if (shape !== "none") ctx.restore();
  return c.toDataURL("image/png");
}

/** Validates and shrinks an uploaded logo to a small square-ish PNG/WebP data URL (kept with the design). */
export async function prepareLogoFile(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) throw new Error("Use a PNG, JPG, WebP or SVG image.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Logo must be under 5 MB.");
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    if (img.width < 32 || img.height < 32) throw new Error("Logo is too small (min 32×32 px).");
    const max = 256;
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    let data = c.toDataURL("image/webp", 0.9);
    if (!data.startsWith("data:image/webp")) data = c.toDataURL("image/png");
    if (data.length > 190_000) data = c.toDataURL("image/jpeg", 0.85);
    if (data.length > 190_000) throw new Error("Logo is too detailed. Try a simpler image.");
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ------------------------------- the QR code ------------------------------ */

/**
 * qr-code-styling writes each character's low byte, which garbles Telugu/Hindi/emoji. Passing the
 * UTF-8 bytes as a "binary string" makes the code carry proper UTF-8 that phones decode correctly.
 */
export function toUtf8Binary(s: string): string {
  if (/^[\x00-\x7F]*$/.test(s)) return s;
  return Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join("");
}

async function moduleCount(payload: string, ecc: string) {
  const QR = await import("qrcode");
  const bytes = new TextEncoder().encode(payload);
  return QR.create([{ data: bytes, mode: "byte" }] as never, { errorCorrectionLevel: ecc as "L" }).modules.size;
}

async function makeStyling(payload: string, style: QrStyle, size: number, type: "canvas" | "svg", logo: string | null) {
  const { default: QRCodeStyling } = await import("qr-code-styling");
  const ecc = effectiveEcc(style);
  const modules = await moduleCount(payload, ecc);
  const margin = Math.round((size * style.quietZone) / (modules + style.quietZone * 2));
  const colorOpts = style.fg2
    ? { gradient: { type: style.gradientType, rotation: (style.gradientRotation * Math.PI) / 180, colorStops: [{ offset: 0, color: style.fg }, { offset: 1, color: style.fg2 }] } }
    : { color: style.fg };
  return new QRCodeStyling({
    width: size,
    height: size,
    type,
    data: toUtf8Binary(payload),
    margin,
    qrOptions: { errorCorrectionLevel: ecc, mode: "Byte" },
    dotsOptions: { type: style.dotType, ...colorOpts },
    cornersSquareOptions: { type: style.cornerSquareType, ...(style.cornerColor ? { color: style.cornerColor } : colorOpts) },
    cornersDotOptions: { type: style.cornerDotType, ...(style.cornerColor ? { color: style.cornerColor } : colorOpts) },
    backgroundOptions: { color: style.transparent ? "transparent" : style.bg },
    ...(logo ? { image: logo, imageOptions: { imageSize: style.logo.size, margin: 0, hideBackgroundDots: true, crossOrigin: "anonymous" } } : {}),
  });
}

/* --------------------------------- frames --------------------------------- */

interface FrameBox {
  width: number;
  height: number;
  qrX: number;
  qrY: number;
  qrSize: number;
}

function frameBox(style: QrStyle, size: number): FrameBox {
  const f = style.frame.style;
  if (f === "none") return { width: size, height: size, qrX: 0, qrY: 0, qrSize: size };
  const pad = Math.round(size * 0.06);
  const label = f === "badge" || f === "ticket" ? Math.round(size * 0.2) : 0;
  return { width: size + pad * 2, height: size + pad * 2 + label, qrX: pad, qrY: pad, qrSize: size };
}

function drawFrame(ctx: CanvasRenderingContext2D, style: QrStyle, box: FrameBox) {
  const { color, text, textColor } = style.frame;
  const f = style.frame.style;
  const { width: W, height: H } = box;
  const r = f === "simple" ? W * 0.02 : W * 0.07;
  ctx.fillStyle = style.transparent ? "rgba(0,0,0,0)" : style.bg;
  if (f === "simple" || f === "rounded") {
    ctx.lineWidth = Math.max(4, W * 0.018);
    ctx.strokeStyle = color;
    roundRect(ctx, ctx.lineWidth / 2, ctx.lineWidth / 2, W - ctx.lineWidth, H - ctx.lineWidth, r);
    if (!style.transparent) ctx.fill();
    ctx.stroke();
    return;
  }
  // badge / ticket: coloured card with a label strip below the code
  ctx.fillStyle = color;
  roundRect(ctx, 0, 0, W, H, r);
  ctx.fill();
  if (f === "ticket") {
    ctx.globalCompositeOperation = "destination-out";
    const notch = W * 0.035;
    const y = box.qrY + box.qrSize + (H - box.qrY - box.qrSize) * 0.12;
    ctx.beginPath();
    ctx.arc(0, y, notch, 0, Math.PI * 2);
    ctx.arc(W, y, notch, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }
  // light panel behind the QR keeps it scannable on any frame colour
  ctx.fillStyle = style.transparent ? "#FFFFFF" : style.bg;
  roundRect(ctx, box.qrX - W * 0.02, box.qrY - W * 0.02, box.qrSize + W * 0.04, box.qrSize + W * 0.04, W * 0.04);
  ctx.fill();
  if (text) {
    const labelTop = box.qrY + box.qrSize + W * 0.02;
    const labelH = H - labelTop;
    ctx.fillStyle = textColor;
    ctx.font = `700 ${Math.round(labelH * 0.42)}px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text.toUpperCase(), W / 2, labelTop + labelH / 2, W * 0.9);
  }
}

/* --------------------------------- public API ------------------------------- */

/** Raster render (PNG source for preview, PNG/JPG/PDF export and the scan check). */
export async function renderQrCanvas(payload: string, style: QrStyle, size = 1024): Promise<HTMLCanvasElement> {
  const logo = await composeLogo(style);
  const qr = await makeStyling(payload, style, size, "canvas", logo);
  const blob = (await qr.getRawData("png")) as Blob;
  const bmp = await createImageBitmap(blob);
  const box = frameBox(style, size);
  const c = document.createElement("canvas");
  c.width = box.width;
  c.height = box.height;
  const ctx = c.getContext("2d")!;
  if (style.frame.style !== "none") drawFrame(ctx, style, box);
  ctx.drawImage(bmp, box.qrX, box.qrY, box.qrSize, box.qrSize);
  bmp.close();
  return c;
}

/** Vector render; frames are added as SVG shapes around the code. */
export async function renderQrSvg(payload: string, style: QrStyle, size = 1024): Promise<string> {
  const logo = await composeLogo(style);
  const qr = await makeStyling(payload, style, size, "svg", logo);
  const blob = (await qr.getRawData("svg")) as Blob;
  const inner = (await blob.text()).replace(/^<\?xml[^>]*>\s*/, "");
  if (style.frame.style === "none") return inner;
  const box = frameBox(style, size);
  const { color, text, textColor } = style.frame;
  const f = style.frame.style;
  const W = box.width;
  const H = box.height;
  const r = f === "simple" ? W * 0.02 : W * 0.07;
  const sw = Math.max(4, W * 0.018);
  const esc = (s: string) => s.replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m]!);
  const bgFill = style.transparent ? "none" : style.bg;
  let shapes = "";
  if (f === "simple" || f === "rounded") {
    shapes = `<rect x="${sw / 2}" y="${sw / 2}" width="${W - sw}" height="${H - sw}" rx="${r}" fill="${bgFill}" stroke="${color}" stroke-width="${sw}"/>`;
  } else {
    const labelTop = box.qrY + box.qrSize + W * 0.02;
    const labelH = H - labelTop;
    shapes =
      `<rect width="${W}" height="${H}" rx="${r}" fill="${color}"/>` +
      (f === "ticket" ? `<circle cx="0" cy="${box.qrY + box.qrSize + (H - box.qrY - box.qrSize) * 0.12}" r="${W * 0.035}" fill="#fff"/><circle cx="${W}" cy="${box.qrY + box.qrSize + (H - box.qrY - box.qrSize) * 0.12}" r="${W * 0.035}" fill="#fff"/>` : "") +
      `<rect x="${box.qrX - W * 0.02}" y="${box.qrY - W * 0.02}" width="${box.qrSize + W * 0.04}" height="${box.qrSize + W * 0.04}" rx="${W * 0.04}" fill="${style.transparent ? "#FFFFFF" : style.bg}"/>` +
      (text ? `<text x="${W / 2}" y="${labelTop + labelH / 2}" fill="${textColor}" font-family="ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-weight="700" font-size="${Math.round(labelH * 0.42)}" text-anchor="middle" dominant-baseline="central">${esc(text.toUpperCase())}</text>` : "");
  }
  const nested = inner.replace(/^<svg\b/, `<svg x="${box.qrX}" y="${box.qrY}"`);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${shapes}${nested}</svg>`;
}

/** Reads a code the way phone scanners do: ZXing (used by many Android scanners) and jsQR. */
export async function decodeQr(canvas: HTMLCanvasElement): Promise<string[]> {
  const max = 900;
  const scale = Math.min(1, max / Math.max(canvas.width, canvas.height));
  const c = document.createElement("canvas");
  c.width = Math.round(canvas.width * scale);
  c.height = Math.round(canvas.height * scale);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#FFFFFF"; // transparent codes are checked on white
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(canvas, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const found: string[] = [];
  const [{ default: jsQR }, zx] = await Promise.all([import("jsqr"), import("@zxing/library")]);
  const j = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
  if (j) found.push(j.data);
  try {
    const lum = new Uint8ClampedArray(img.width * img.height);
    for (let i = 0; i < lum.length; i++) lum[i] = (img.data[i * 4]! * 299 + img.data[i * 4 + 1]! * 587 + img.data[i * 4 + 2]! * 114) / 1000;
    const reader = new zx.QRCodeReader();
    const hints = new Map([[zx.DecodeHintType.TRY_HARDER, true]]);
    found.push(reader.decode(new zx.BinaryBitmap(new zx.HybridBinarizer(new zx.RGBLuminanceSource(lum, img.width, img.height))), hints).getText());
  } catch {
    /* not found by ZXing */
  }
  return found;
}

/** True when a scanner reads back exactly the intended content. */
export async function verifyScannable(canvas: HTMLCanvasElement, expected: string): Promise<boolean> {
  return (await decodeQr(canvas)).includes(expected);
}

/* --------------------------------- exports -------------------------------- */

function canvasBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("Export failed"))), type, quality));
}

function onWhite(c: HTMLCanvasElement) {
  const out = document.createElement("canvas");
  out.width = c.width;
  out.height = c.height;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(c, 0, 0);
  return out;
}

/**
 * Minimal single-page PDF with the code as a high-quality JPEG, sized for print at 300 dpi
 * (e.g. a 2400 px export prints 8 × 8 inches; scale down freely when printing).
 */
export async function pdfFromCanvas(c: HTMLCanvasElement): Promise<Blob> {
  const jpg = new Uint8Array(await (await canvasBlob(onWhite(c), "image/jpeg", 0.95)).arrayBuffer());
  const wPt = (c.width * 72) / 300;
  const hPt = (c.height * 72) / 300;
  const margin = 36;
  const pageW = wPt + margin * 2;
  const pageH = hPt + margin * 2;
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (b: Uint8Array | string) => {
    const bytes = typeof b === "string" ? enc.encode(b) : b;
    parts.push(bytes);
    length += bytes.length;
  };
  const obj = (n: number, body: (string | Uint8Array)[]) => {
    offsets[n] = length;
    push(`${n} 0 obj\n`);
    body.forEach(push);
    push("\nendobj\n");
  };
  const content = `q ${wPt.toFixed(2)} 0 0 ${hPt.toFixed(2)} ${margin} ${margin} cm /Im0 Do Q`;
  push("%PDF-1.4\n%âãÏÓ\n");
  obj(1, ["<< /Type /Catalog /Pages 2 0 R >>"]);
  obj(2, ["<< /Type /Pages /Kids [3 0 R] /Count 1 >>"]);
  obj(3, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`]);
  obj(4, [`<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`, jpg, "\nendstream"]);
  obj(5, [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]);
  const xref = length;
  push(`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}

export async function exportQr(payload: string, style: QrStyle, format: QrExportFormat, size: number): Promise<Blob> {
  if (format === "svg") return new Blob([await renderQrSvg(payload, style, size)], { type: "image/svg+xml" });
  const c = await renderQrCanvas(payload, style, size);
  if (format === "png") return canvasBlob(c, "image/png");
  if (format === "jpg") return canvasBlob(onWhite(c), "image/jpeg", 0.95);
  return pdfFromCanvas(c);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
