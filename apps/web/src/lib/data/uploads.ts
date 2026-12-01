"use client";

import { MAX_AUDIO_BYTES, MAX_IMAGE_BYTES } from "@lsc/constants";
import type { ApiResponse } from "@lsc/shared-types";
import { getFirebaseAuth } from "@/lib/firebase/client";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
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
  const types = kind === "audio" ? AUDIO_TYPES : kind === "video" ? VIDEO_TYPES : IMAGE_TYPES;
  const maxBytes = kind === "audio" ? MAX_AUDIO_BYTES : kind === "video" ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (!types.includes(file.type)) return "validation.fileType";
  if (file.size > maxBytes) return "validation.fileSize";
  return null;
}

/**
 * Upload files through the authenticated server route `/api/uploads` (backed by Cloudinary,
 * Cloudflare R2, or Vercel Blob — never Firebase Storage) and return their HTTPS URLs.
 */
export async function uploadFiles(files: File[], folder: string, kind: "image" | "audio" | "video" = "image"): Promise<string[]> {
  let token: string | null = null;
  try {
    token = (await getFirebaseAuth().currentUser?.getIdToken()) ?? null;
  } catch {
    token = null;
  }

  const urls: string[] = [];
  for (const file of files) {
    const form = new FormData();
    form.set("file", file);
    form.set("folder", folder.replace(/^\/+|\/+$/g, ""));
    form.set("kind", kind);
    const res = await fetch("/api/uploads", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    const json = (await res.json().catch(() => null)) as ApiResponse<{ url: string; path: string }> | null;
    if (!res.ok || !json?.ok) {
      throw new Error(json && !json.ok ? json.error.message : "File upload failed.");
    }
    urls.push(json.data.url);
  }
  return urls;
}
