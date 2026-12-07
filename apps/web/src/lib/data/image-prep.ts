"use client";

/**
 * Makes any photo from a phone camera or computer safe to upload:
 * - Detects the real format from the file's first bytes (phones often send an empty or wrong
 *   MIME type such as "" / "image/jpg" / "application/octet-stream" — the cause of the
 *   "incorrect format" error after taking a photo).
 * - Converts HEIC/HEIF (iPhone) to JPEG when the browser can't use it directly.
 * - Downscales very large photos to ≤ 2400 px and re-encodes as high-quality JPEG (PNG/WebP kept
 *   when already small), so uploads are fast without visible quality loss.
 */

export type ImageKind = "image/jpeg" | "image/png" | "image/webp" | "image/heic" | null;
const MAX_EDGE = 2400;
const KEEP_BELOW_BYTES = 1.5 * 1024 * 1024;

function readHead(file: Blob): Promise<Uint8Array> {
  const part = file.slice(0, 16);
  if (typeof part.arrayBuffer === "function") return part.arrayBuffer().then((b) => new Uint8Array(b));
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(part);
  });
}

export async function sniffImageType(file: Blob): Promise<ImageKind> {
  const head = await readHead(file);
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image/jpeg";
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return "image/png";
  const ascii = String.fromCharCode(...head);
  if (ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP") return "image/webp";
  if (ascii.slice(4, 8) === "ftyp" && /heic|heix|hevc|hevx|mif1|msf1|heim|heis/.test(ascii.slice(8, 12))) return "image/heic";
  return null;
}

function rename(name: string, ext: string) {
  return `${(name || "photo").replace(/\.[^.]+$/, "")}.${ext}`;
}

async function toJpeg(source: Blob, name: string): Promise<File | null> {
  try {
    const bitmap = await createImageBitmap(source, { imageOrientation: "from-image" } as ImageBitmapOptions);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#fff"; // transparent PNGs get a white background, not black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
    return blob ? new File([blob], rename(name, "jpg"), { type: "image/jpeg", lastModified: Date.now() }) : null;
  } catch {
    return null;
  }
}

/** Returns an upload-ready image file, or throws a friendly message key when it isn't a photo. */
export async function prepareImage(file: File): Promise<File> {
  const real = (await sniffImageType(file)) ?? (/\.(jpe?g)$/i.test(file.name) ? "image/jpeg" : /\.png$/i.test(file.name) ? "image/png" : /\.webp$/i.test(file.name) ? "image/webp" : /\.hei[cf]$/i.test(file.name) ? "image/heic" : null);
  if (!real) throw new Error("validation.fileType");

  if (real === "image/heic") {
    // Safari can decode HEIC natively; other browsers convert with heic2any (loaded only when needed).
    const native = await toJpeg(file, file.name);
    if (native) return native;
    const { default: heic2any } = await import("heic2any");
    const out = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.88 });
    const blob = Array.isArray(out) ? out[0]! : out;
    return (await toJpeg(blob, file.name)) ?? new File([blob], rename(file.name, "jpg"), { type: "image/jpeg" });
  }

  const needsWork = file.size > KEEP_BELOW_BYTES || file.type !== real;
  if (!needsWork) return file;
  if (file.size <= KEEP_BELOW_BYTES) return new File([file], file.name || rename("photo", real.split("/")[1]!), { type: real, lastModified: file.lastModified }); // just fix the MIME type
  return (await toJpeg(file, file.name)) ?? new File([file], file.name, { type: real });
}
