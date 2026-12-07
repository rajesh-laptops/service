"use client";

import { MAX_AUDIO_BYTES, MAX_IMAGE_BYTES } from "@lsc/constants";
import type { ApiResponse } from "@lsc/shared-types";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { prepareImage } from "./image-prep";

const AUDIO_TYPES = ["audio/webm", "audio/ogg", "audio/mpeg", "audio/mp4", "audio/aac", "audio/wav", "audio/x-m4a"];
const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export interface UploadStatus {
  configured: boolean;
  provider: "cloudinary" | "r2" | "vercel_blob" | "none";
  missing: string[];
  message: string;
}

const FALLBACK_STATUS: UploadStatus = {
  configured: false,
  provider: "none",
  missing: [],
  message: "Media uploads are currently unavailable.",
};

let cachedStatus: Promise<UploadStatus> | null = null;

export function getUploadStatus(): Promise<UploadStatus> {
  if (cachedStatus) return cachedStatus;
  const req: Promise<UploadStatus> = fetch("/api/uploads/status", { cache: "no-store" })
    .then((res) => res.json() as Promise<ApiResponse<UploadStatus>>)
    .then((json): UploadStatus => (json.ok ? json.data : FALLBACK_STATUS))
    .catch((): UploadStatus => FALLBACK_STATUS);
  cachedStatus = req;
  return req;
}

export function validateUpload(file: File, kind: "image" | "audio" | "video"): string | null {
  const maxBytes = kind === "audio" ? MAX_AUDIO_BYTES : kind === "video" ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (kind === "image") {
    // Phones often report an empty/odd type for camera photos: the real format is detected from
    // the file itself in prepareImage(), and big photos are optimised there, so only reject
    // things that are clearly not images. (Size is checked after optimisation, on the server.)
    const looksImage = !file.type || file.type.startsWith("image/") || file.type === "application/octet-stream" || /\.(jpe?g|png|webp|hei[cf])$/i.test(file.name);
    return looksImage ? null : "validation.fileType";
  }
  const types = kind === "audio" ? AUDIO_TYPES : VIDEO_TYPES;
  if (!types.includes(file.type)) return "validation.fileType";
  if (file.size > maxBytes) return "validation.fileSize";
  return null;
}

/**
 * Upload files through the authenticated server route `/api/uploads` (backed by Cloudinary,
 * Cloudflare R2, or Vercel Blob — never Firebase Storage) and return their HTTPS URLs.
 */
export interface UploadProgress {
  /** 0–1 across all files. */
  fraction: number;
  done: number;
  total: number;
}

function postWithProgress(form: FormData, token: string | null, onProgress?: (loaded: number, total: number) => void): Promise<ApiResponse<{ url: string; path: string }> | null> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads");
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.timeout = 120_000;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded, e.total);
    xhr.onload = () => {
      try {
        resolve(JSON.parse(xhr.responseText));
      } catch {
        resolve(null);
      }
    };
    xhr.onerror = xhr.ontimeout = () => resolve(null);
    xhr.send(form);
  });
}

/**
 * Upload files through the authenticated server route `/api/uploads` (Firebase Storage) and
 * return their URLs. Images are prepared first (real format detected, HEIC converted, large
 * photos optimised) and progress is reported per byte.
 */
export async function uploadFiles(files: File[], folder: string, kind: "image" | "audio" | "video" = "image", onProgress?: (p: UploadProgress) => void): Promise<string[]> {
  let token: string | null = null;
  try {
    token = (await getFirebaseAuth().currentUser?.getIdToken()) ?? null;
  } catch {
    token = null;
  }
  const prepared = kind === "image" ? await Promise.all(files.map((f) => prepareImage(f))) : files;
  const urls: string[] = [];
  for (const [i, file] of prepared.entries()) {
    const form = new FormData();
    form.set("file", file);
    form.set("folder", folder.replace(/^\/+|\/+$/g, ""));
    form.set("kind", kind);
    onProgress?.({ fraction: i / prepared.length, done: i, total: prepared.length });
    const json = await postWithProgress(form, token, (loaded, total) => onProgress?.({ fraction: (i + loaded / Math.max(1, total)) / prepared.length, done: i, total: prepared.length }));
    if (!json?.ok) throw new Error(json && !json.ok ? json.error.message : "File upload failed. Check your connection and try again.");
    urls.push(json.data.url);
  }
  onProgress?.({ fraction: 1, done: prepared.length, total: prepared.length });
  return urls;
}
