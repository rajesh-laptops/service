import "server-only";
import { createHash, createHmac } from "node:crypto";
import { AppError, isAdminConfigured, mediaBucketName, uploadMediaObject } from "@lsc/server";

export type MediaStorageProvider = "firebase" | "cloudinary" | "r2" | "vercel_blob" | "none";

export interface MediaStorageStatus {
  configured: boolean;
  provider: MediaStorageProvider;
  missing: string[];
  message: string;
}

type Env = Record<string, string | undefined>;

const CLOUDINARY_KEYS = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"] as const;
const R2_KEYS = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PUBLIC_BASE_URL"] as const;
const VERCEL_BLOB_KEYS = ["BLOB_READ_WRITE_TOKEN"] as const;

function resolveProvider(env: Env): MediaStorageProvider {
  const explicit = env.MEDIA_STORAGE_PROVIDER?.trim().toLowerCase();
  if (explicit === "firebase" || explicit === "cloudinary" || explicit === "r2" || explicit === "vercel_blob" || explicit === "none") {
    return explicit;
  }
  // Default: Firebase Storage whenever a bucket is configured.
  if (mediaBucketName(env)) return "firebase";
  if (CLOUDINARY_KEYS.some((k) => Boolean(env[k]?.trim()))) return "cloudinary";
  if (R2_KEYS.some((k) => Boolean(env[k]?.trim()))) return "r2";
  if (VERCEL_BLOB_KEYS.some((k) => Boolean(env[k]?.trim()))) return "vercel_blob";
  return "none";
}

/** Non-sensitive status for health checks and upload controls. Never returns secret values. */
export function getMediaStorageStatus(env: Env = process.env): MediaStorageStatus {
  const provider = resolveProvider(env);
  if (provider === "none") {
    return {
      configured: false,
      provider: "none",
      missing: ["MEDIA_STORAGE_PROVIDER"],
      message: "Media uploads are disabled because no storage is configured (set FIREBASE_STORAGE_BUCKET for Firebase Storage).",
    };
  }
  if (provider === "firebase") {
    const missing = [
      ...(mediaBucketName(env) ? [] : ["FIREBASE_STORAGE_BUCKET"]),
      ...(isAdminConfigured(env) ? [] : ["FIREBASE_SERVICE_ACCOUNT_JSON"]),
    ];
    return missing.length > 0
      ? { configured: false, provider, missing, message: `Firebase Storage is missing: ${missing.join(", ")}.` }
      : { configured: true, provider, missing: [], message: "Media storage is configured (Firebase Storage)." };
  }
  const required = provider === "cloudinary" ? CLOUDINARY_KEYS : provider === "r2" ? R2_KEYS : VERCEL_BLOB_KEYS;
  const missing = required.filter((k) => !env[k]?.trim());
  if (missing.length > 0) {
    return {
      configured: false,
      provider,
      missing,
      message: `Media storage provider "${provider}" is missing required environment variables: ${missing.join(", ")}.`,
    };
  }
  return {
    configured: true,
    provider,
    missing: [],
    message: `Media storage is configured (${provider}).`,
  };
}

export interface UploadResult {
  url: string;
  key: string;
  provider: Exclude<MediaStorageProvider, "none">;
}

function sanitizeSegment(name: string): string {
  const clean = name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return (clean || "upload").slice(-64);
}

function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

async function uploadToCloudinary(
  bytes: Buffer,
  opts: { contentType: string; folder: string; filename: string },
  env: Env,
): Promise<UploadResult> {
  const cloudName = env.CLOUDINARY_CLOUD_NAME!.trim();
  const apiKey = env.CLOUDINARY_API_KEY!.trim();
  const apiSecret = env.CLOUDINARY_API_SECRET!.trim();
  const timestamp = String(Math.floor(Date.now() / 1000));
  const folder = opts.folder.replace(/^\/+|\/+$/g, "");
  const publicId = `${Date.now()}-${sanitizeSegment(opts.filename).replace(/\.[^.]+$/, "")}`;
  const sigBase = `folder=${folder}&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const signature = createHash("sha1").update(sigBase).digest("hex");

  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(bytes)], { type: opts.contentType }), sanitizeSegment(opts.filename));
  form.set("api_key", apiKey);
  form.set("timestamp", timestamp);
  form.set("folder", folder);
  form.set("public_id", publicId);
  form.set("signature", signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/auto/upload`, {
    method: "POST",
    body: form,
  });
  const json = (await res.json().catch(() => null)) as { secure_url?: string; public_id?: string; error?: { message?: string } } | null;
  if (!res.ok || !json?.secure_url) {
    throw new AppError("INTERNAL", json?.error?.message ?? "Cloudinary upload failed.", { expose: true });
  }
  return { url: json.secure_url, key: json.public_id ?? `${folder}/${publicId}`, provider: "cloudinary" };
}

async function uploadToVercelBlob(
  bytes: Buffer,
  opts: { contentType: string; folder: string; filename: string },
  env: Env,
): Promise<UploadResult> {
  const token = env.BLOB_READ_WRITE_TOKEN!.trim();
  const key = `${opts.folder.replace(/^\/+|\/+$/g, "")}/${Date.now()}-${sanitizeSegment(opts.filename)}`;
  const res = await fetch(`https://blob.vercel-storage.com/${key.split("/").map(encodeURIComponent).join("/")}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": opts.contentType,
      "x-content-type": opts.contentType,
      "x-add-random-suffix": "1",
    },
    body: new Uint8Array(bytes),
  });
  const json = (await res.json().catch(() => null)) as { url?: string; pathname?: string; error?: { message?: string } } | null;
  if (!res.ok || !json?.url) {
    throw new AppError("INTERNAL", json?.error?.message ?? "Vercel Blob upload failed.", { expose: true });
  }
  return { url: json.url, key: json.pathname ?? key, provider: "vercel_blob" };
}

async function uploadToR2(
  bytes: Buffer,
  opts: { contentType: string; folder: string; filename: string },
  env: Env,
): Promise<UploadResult> {
  const accountId = env.R2_ACCOUNT_ID!.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID!.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY!.trim();
  const bucket = env.R2_BUCKET!.trim();
  const publicBaseUrl = env.R2_PUBLIC_BASE_URL!.trim().replace(/\/+$/, "");

  const key = `${opts.folder.replace(/^\/+|\/+$/g, "")}/${Date.now()}-${sanitizeSegment(opts.filename)}`;
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${encodeURIComponent(bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = "auto";
  const service = "s3";
  const payloadHash = sha256Hex(bytes);

  const canonicalHeaders =
    `content-type:${opts.contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = ["PUT", canonicalUri, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, sha256Hex(canonicalRequest)].join("\n");

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(`https://${host}${canonicalUri}`, {
    method: "PUT",
    headers: {
      "Content-Type": opts.contentType,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      Authorization: authorization,
    },
    body: new Uint8Array(bytes),
  });
  if (!res.ok) {
    throw new AppError("INTERNAL", `Cloudflare R2 upload failed (${res.status}).`, { expose: true });
  }
  return { url: `${publicBaseUrl}/${key}`, key, provider: "r2" };
}

/** Upload validated bytes to the configured provider (Firebase Storage by default). */
export async function uploadToConfiguredProvider(
  bytes: Buffer,
  opts: { contentType: string; folder: string; filename: string },
  env: Env = process.env,
): Promise<UploadResult> {
  const status = getMediaStorageStatus(env);
  if (!status.configured || status.provider === "none") {
    throw new AppError("NOT_CONFIGURED", status.message);
  }
  if (status.provider === "firebase") return { ...(await uploadMediaObject(bytes, opts, env)), provider: "firebase" };
  if (status.provider === "cloudinary") return uploadToCloudinary(bytes, opts, env);
  if (status.provider === "vercel_blob") return uploadToVercelBlob(bytes, opts, env);
  return uploadToR2(bytes, opts, env);
}
