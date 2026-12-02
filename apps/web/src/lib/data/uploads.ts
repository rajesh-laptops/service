"use client";

import { ref, uploadBytes } from "firebase/storage";
import { MAX_AUDIO_BYTES, MAX_IMAGE_BYTES } from "@lsc/constants";
import { getFirebaseStorage } from "@/lib/firebase/client";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
const AUDIO_TYPES = ["audio/webm", "audio/ogg", "audio/mpeg", "audio/mp4", "audio/aac", "audio/wav", "audio/x-m4a"];

export function validateUpload(file: File, kind: "image" | "audio"): string | null {
  const types = kind === "image" ? IMAGE_TYPES : AUDIO_TYPES;
  if (!types.includes(file.type)) return "validation.fileType";
  if (file.size > (kind === "image" ? MAX_IMAGE_BYTES : MAX_AUDIO_BYTES)) return "validation.fileSize";
  return null;
}

/** Upload files into a rules-protected folder and return their storage paths (never public URLs). */
export async function uploadFiles(files: File[], folder: string): Promise<string[]> {
  const storage = getFirebaseStorage();
  const paths: string[] = [];
  for (const file of files) {
    const safe = file.name.toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(-60);
    const path = `${folder.replace(/\/$/, "")}/${Date.now()}-${safe}`;
    await uploadBytes(ref(storage, path), file, { contentType: file.type });
    paths.push(path);
  }
  return paths;
}
