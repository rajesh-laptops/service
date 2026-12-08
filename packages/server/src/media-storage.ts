import { randomUUID } from "node:crypto";
import { getStorage } from "firebase-admin/storage";
import { getAdminApp } from "./firebase";
import { AppError } from "./errors";

type Env = Record<string, string | undefined>;

/**
 * Firebase Storage for uploaded media. Every write goes through the server (Admin SDK) after the
 * upload route has checked the caller, folder, file type and size — browsers never write directly.
 *
 *  - Public folders (website gallery, blog, refurbished, dealer listing photos, branding) get a
 *    Firebase download-token URL served from Google's CDN with a 1-year immutable cache.
 *  - Private folders (attendance selfies, customer/service photos, dealer submissions) are never
 *    given a public URL: the app stores `/api/media/<path>`, which checks the signed-in user and
 *    redirects to a signed URL that expires after a few minutes.
 *  - Attendance selfies are deleted automatically after ATTENDANCE_RETENTION_DAYS by a bucket
 *    lifecycle rule (see ensureMediaLifecycle).
 */

export const PRIVATE_MEDIA_PREFIXES = ["attendance/", "customers/", "repairs/", "invoices/"] as const;
export const ATTENDANCE_RETENTION_DAYS = 30;
export const MEDIA_ROUTE_PREFIX = "/api/media/";

export function mediaBucketName(env: Env = process.env): string | null {
  let fromFunctions = "";
  try {
    fromFunctions = env.FIREBASE_CONFIG ? ((JSON.parse(env.FIREBASE_CONFIG) as { storageBucket?: string }).storageBucket ?? "") : "";
  } catch {
    fromFunctions = "";
  }
  const name = (env.FIREBASE_STORAGE_BUCKET || env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || fromFunctions || "").trim().replace(/^gs:\/\//, "").replace(/\/+$/, "");
  return name || null;
}

/** Dealer submission files (photos, voice notes) are private; dealer listing photos are public. */
export function isPrivateMediaPath(path: string): boolean {
  if (PRIVATE_MEDIA_PREFIXES.some((p) => path.startsWith(p))) return true;
  return /^dealers\/[^/]+\/submissions\//.test(path);
}

function bucket(env: Env = process.env) {
  const name = mediaBucketName(env);
  if (!name) throw new AppError("NOT_CONFIGURED", "Firebase Storage bucket is not configured (set FIREBASE_STORAGE_BUCKET).");
  return getStorage(getAdminApp(env)).bucket(name);
}

function sanitizeSegment(name: string): string {
  const clean = name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return (clean || "upload").slice(-64);
}

export function publicDownloadUrl(bucketName: string, path: string, token: string): string {
  return `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucketName)}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}

export interface FirebaseUploadResult {
  url: string;
  key: string;
}

export async function uploadMediaObject(
  bytes: Buffer,
  opts: { contentType: string; folder: string; filename: string },
  env: Env = process.env,
): Promise<FirebaseUploadResult> {
  const b = bucket(env);
  const folder = opts.folder.replace(/^\/+|\/+$/g, "");
  const key = `${folder}/${Date.now()}-${randomUUID().slice(0, 8)}-${sanitizeSegment(opts.filename)}`;
  const isPrivate = isPrivateMediaPath(key);
  const token = randomUUID();
  await b.file(key).save(bytes, {
    resumable: false,
    contentType: opts.contentType,
    metadata: {
      contentType: opts.contentType,
      // Object names are unique, so public files can be cached forever by browsers and CDNs.
      cacheControl: isPrivate ? "private, max-age=0, no-store" : "public, max-age=31536000, immutable",
      contentDisposition: "inline",
      // Private objects get no download token, so they are reachable only through signed URLs.
      metadata: isPrivate ? { private: "true" } : { firebaseStorageDownloadTokens: token },
    },
  });
  return { url: isPrivate ? `${MEDIA_ROUTE_PREFIX}${key}` : publicDownloadUrl(b.name, key, token), key };
}

/** Short-lived signed URL for a private object; null when the file no longer exists (e.g. auto-deleted). */
export async function signedMediaUrl(path: string, ttlSeconds = 300, env: Env = process.env): Promise<string | null> {
  const file = bucket(env).file(path);
  const [exists] = await file.exists();
  if (!exists) return null;
  const [url] = await file.getSignedUrl({ version: "v4", action: "read", expires: Date.now() + ttlSeconds * 1000 });
  return url;
}

/**
 * Makes sure the bucket deletes attendance selfies after ATTENDANCE_RETENTION_DAYS. Idempotent and
 * keeps any other lifecycle rules. Runs from the daily cron; it needs the service account to be
 * allowed to update the bucket — if it is not, the error explains the one-time manual step.
 */
export async function ensureMediaLifecycle(env: Env = process.env): Promise<{ ok: boolean; changed: boolean; message: string }> {
  try {
    const b = bucket(env);
    const [meta] = await b.getMetadata();
    const rules = (meta.lifecycle?.rule ?? []) as Array<{ action?: { type?: string }; condition?: { age?: number; matchesPrefix?: string[] } }>;
    const present = rules.some(
      (r) => r.action?.type === "Delete" && r.condition?.age === ATTENDANCE_RETENTION_DAYS && (r.condition?.matchesPrefix ?? []).includes("attendance/"),
    );
    if (present) return { ok: true, changed: false, message: "Attendance selfie auto-delete rule is active." };
    const next = [
      ...rules.filter((r) => !(r.action?.type === "Delete" && (r.condition?.matchesPrefix ?? []).includes("attendance/"))),
      { action: { type: "Delete" }, condition: { age: ATTENDANCE_RETENTION_DAYS, matchesPrefix: ["attendance/"] } },
    ];
    await b.setMetadata({ lifecycle: { rule: next as unknown as NonNullable<typeof meta.lifecycle>["rule"] } });
    return { ok: true, changed: true, message: `Attendance selfies now auto-delete after ${ATTENDANCE_RETENTION_DAYS} days.` };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      changed: false,
      message: `Could not set the auto-delete rule automatically (${reason}). Add it once in Google Cloud Console → Cloud Storage → bucket → Lifecycle.`,
    };
  }
}
