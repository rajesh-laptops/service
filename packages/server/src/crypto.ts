import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

/** Deterministic Firestore document id for idempotent creates. */
export function deterministicId(...parts: string[]): string {
  return sha256(parts.join("|")).slice(0, 24);
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

const REPAIR_ID_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // 31 unambiguous chars (no 0/O/1/I/L)

/**
 * Generates an unpredictable, high-entropy customer Repair ID such as `RLR-7K4M-9P2X`.
 * 31^8 (~852 billion combinations) prevents sequential guessing without requiring customer OTP.
 */
export function generateRepairId(): string {
  const buf = randomBytes(8);
  let chars = "";
  for (let i = 0; i < 8; i++) {
    chars += REPAIR_ID_ALPHABET[buf[i]! % REPAIR_ID_ALPHABET.length];
  }
  return `RLR-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

const DEFAULT_PUBLIC_SITE_URL = "https://laptoprefix.in";

export function publicSiteBaseUrl(): string {
  const rawBase =
    process.env.PUBLIC_SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    DEFAULT_PUBLIC_SITE_URL;
  // Only http(s) origins are ever used in customer links (blocks javascript:/data: misconfiguration).
  if (!/^https?:\/\/[^\s/]+/i.test(rawBase)) return DEFAULT_PUBLIC_SITE_URL;
  return rawBase.replace(/\/+$/, "");
}

/**
 * Relative tracking path for a Repair ID, optionally carrying a single-use estimate approval token.
 */
function trackingSecret(): string | null {
  const s = (process.env.TRACKING_LINK_SECRET || process.env.CRON_SECRET || "").trim();
  return s.length >= 16 ? s : null;
}

/**
 * Short signature that proves a tracking link came from us (WhatsApp messages, booking confirmation),
 * so the customer can open it without typing their mobile number. Null when no secret is configured.
 */
export function trackingKeyFor(repairId: string): string | null {
  const secret = trackingSecret();
  if (!secret) return null;
  return createHmac("sha256", secret).update(`track:${repairId.trim().toUpperCase()}`).digest("base64url").slice(0, 22);
}

export function verifyTrackingKey(repairId: string, key: string | null | undefined): boolean {
  const expected = trackingKeyFor(repairId);
  if (!expected || !key || key.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(key));
}

export function trackingPathFor(repairId: string, approvalToken?: string | null): string {
  const params = new URLSearchParams({ id: repairId.trim().toUpperCase() });
  const k = trackingKeyFor(repairId);
  if (k) params.set("k", k);
  if (approvalToken && approvalToken.trim()) {
    params.set("approvalToken", approvalToken.trim());
  }
  return `/track?${params.toString()}`;
}

/**
 * Absolute customer-facing tracking URL derived from configured site URL with safe fallback.
 */
export function trackingUrlFor(repairId: string, approvalToken?: string | null): string {
  return `${publicSiteBaseUrl()}${trackingPathFor(repairId, approvalToken)}`;
}

/**
 * Absolute staff/dealer invitation URL for `/invite/{token}`.
 */
export function inviteUrlFor(invitePath: string): string {
  if (/^https?:\/\//i.test(invitePath)) return invitePath;
  const normalized = invitePath.startsWith("/") ? invitePath : `/${invitePath}`;
  return `${publicSiteBaseUrl()}${normalized}`;
}

