import "@/lib/storage/bucket-default";
import { MAX_AUDIO_BYTES, MAX_IMAGE_BYTES } from "@lsc/constants";
import { AppError, isActiveDealerWithPermission, loadCaller, verifyIdTokenStrict, type Caller } from "@lsc/server";
import { canAccessRepairMedia } from "@/lib/storage/repair-media";
import { bearer, handleError, newRequestId, ok } from "@/lib/api/server";
import { getSession } from "@/lib/session/server";
import { getMediaStorageStatus, uploadToConfiguredProvider } from "@/lib/storage/provider";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
const AUDIO_TYPES = new Set(["audio/webm", "audio/ogg", "audio/mpeg", "audio/mp4", "audio/aac", "audio/wav", "audio/x-m4a"]);
const VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);

async function authorizeFolder(caller: Caller, folder: string): Promise<void> {
  const clean = folder.replace(/^\/+|\/+$/g, "");
  if (!clean || clean.includes("..") || !/^[A-Za-z0-9_/-]{3,200}$/.test(clean)) {
    throw new AppError("VALIDATION_FAILED", "Invalid upload folder.");
  }
  const can = (perm: Caller["permissions"][number]) =>
    caller.role === "admin" || (caller.role === "staff" && caller.permissions.includes(perm));

  if (clean.startsWith("dealers/")) {
    const parts = clean.split("/");
    const targetDealerId = parts[1];
    if (
      caller.role === "dealer" &&
      caller.dealerId &&
      caller.dealerId === targetDealerId &&
      parts[2] === "submissions" &&
      parts.length >= 4 &&
      Boolean(parts[3])
    ) {
      const permitted = await isActiveDealerWithPermission(caller.dealerId, "dealer.submissions.create");
      if (permitted) return;
      throw new AppError("FORBIDDEN", "Your dealer account does not have permission to upload submission files.");
    }
    // Laptop-listing photos: only the owning, active dealer, into dealers/{own id}/products/{listing id}.
    if (
      caller.role === "dealer" &&
      caller.dealerId &&
      caller.dealerId === targetDealerId &&
      parts[2] === "products" &&
      parts.length === 4 &&
      /^[A-Za-z0-9]{20,28}$/.test(parts[3] ?? "")
    ) {
      if (await isActiveDealerWithPermission(caller.dealerId)) return;
      throw new AppError("FORBIDDEN", "Your dealer account is not active.");
    }
    if (can("dealers.manage")) return;
    throw new AppError("FORBIDDEN", "You do not have permission to upload to this dealer folder.");
  }
  if (clean.startsWith("blog/")) {
    if (can("settings.manage")) return;
    throw new AppError("FORBIDDEN", "You do not have permission to upload blog images.");
  }
  if (clean.startsWith("gallery/")) {
    if (can("settings.manage")) return;
    throw new AppError("FORBIDDEN", "You do not have permission to upload website media.");
  }
  if (clean.startsWith("refurbished/")) {
    if (can("inventory.manage")) return;
    throw new AppError("FORBIDDEN", "You do not have permission to upload refurbished listing media.");
  }
  // Attendance check-in photo: a staff member (or admin) may only upload their own, for one IST date.
  if (clean.startsWith("attendance/")) {
    const parts = clean.split("/");
    if ((caller.role === "staff" || caller.role === "admin") && parts.length === 3 && parts[1] === caller.uid && /^\d{4}-\d{2}-\d{2}$/.test(parts[2] ?? "")) return;
    throw new AppError("FORBIDDEN", "You can only upload your own attendance photo.");
  }
  // Laptop photos for a repair (condition, damage, progress, components, completed):
  // admin/staff who work on repairs, or the dealer who owns that repair.
  if (clean.startsWith("repairs/")) {
    const parts = clean.split("/");
    if (parts.length === 3 && parts[2] === "photos" && (await canAccessRepairMedia(caller, parts[1] ?? "", "write"))) return;
    throw new AppError("FORBIDDEN", "You do not have permission to add photos to this repair.");
  }
  if (clean.startsWith("customers/")) {
    if (can("services.create") || can("services.update")) return;
    throw new AppError("FORBIDDEN", "You do not have permission to upload service job attachments.");
  }
  throw new AppError("FORBIDDEN", "Upload folder is not permitted.");
}

async function resolveCaller(req: Request): Promise<Caller> {
  const token = bearer(req);
  if (token) {
    const decoded = await verifyIdTokenStrict(token);
    const caller = await loadCaller(decoded.uid);
    if (!caller) throw new AppError("UNAUTHENTICATED", "Your account is not registered.");
    if (caller.status !== "active") throw new AppError("ACCOUNT_INACTIVE", "Your account is not active.");
    return caller;
  }
  const session = await getSession();
  if (session.kind === "ok") return session.caller;
  if (session.kind === "inactive") throw new AppError("ACCOUNT_INACTIVE", "Your account is not active.");
  throw new AppError("UNAUTHENTICATED", "Please sign in to upload files.");
}

/**
 * Authenticated, provider-independent media upload endpoint.
 * Validates session/token, RBAC folder scope, MIME type, and file size, then uploads
 * to the configured external provider (Cloudinary, Cloudflare R2, or Vercel Blob).
 */
export async function POST(req: Request) {
  const requestId = req.headers.get("x-request-id") ?? newRequestId();
  try {
    const caller = await resolveCaller(req);
    const status = getMediaStorageStatus();
    if (!status.configured) {
      throw new AppError("NOT_CONFIGURED", status.message);
    }

    const form = await req.formData();
    const file = form.get("file");
    const folder = String(form.get("folder") ?? "").trim();
    const kind = String(form.get("kind") ?? "image").trim().toLowerCase() as "image" | "audio" | "video";

    if (!(file instanceof File)) {
      throw new AppError("VALIDATION_FAILED", "No file was provided.");
    }
    await authorizeFolder(caller, folder);

    const allowed = kind === "audio" ? AUDIO_TYPES : kind === "video" ? VIDEO_TYPES : IMAGE_TYPES;
    const maxBytes = kind === "audio" ? MAX_AUDIO_BYTES : kind === "video" ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    if (!allowed.has(file.type)) {
      throw new AppError("VALIDATION_FAILED", `Unsupported file type (${file.type || "unknown"}).`);
    }
    if (file.size <= 0 || file.size > maxBytes) {
      throw new AppError("VALIDATION_FAILED", `File size must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB.`);
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const uploaded = await uploadToConfiguredProvider(bytes, {
      contentType: file.type,
      folder,
      filename: file.name || `upload.${kind === "audio" ? "webm" : kind === "video" ? "mp4" : "jpg"}`,
    });
    return ok({ url: uploaded.url, path: uploaded.url, key: uploaded.key, provider: uploaded.provider }, requestId, 201);
  } catch (error) {
    return handleError(error, "uploads.post", requestId);
  }
}
