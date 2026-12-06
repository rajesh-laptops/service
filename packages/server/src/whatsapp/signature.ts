import { createHmac, timingSafeEqual } from "node:crypto";

/** Verify Meta's X-Hub-Signature-256 (HMAC-SHA256 of the raw body) in constant time. */
export function verifyMetaSignature(rawBody: Buffer | string, header: string | null | undefined, appSecret: string | null | undefined): boolean {
  if (!header || !header.startsWith("sha256=") || !appSecret) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  const hex = header.slice(7);
  if (!/^[0-9a-f]{64}$/i.test(hex)) return false;
  const received = Buffer.from(hex, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

/** GET verification handshake: returns the challenge to echo, or null to reject. */
export function verifySubscription(params: Record<string, unknown>, verifyToken: string | null | undefined): string | null {
  const mode = params["hub.mode"];
  const rawToken = params["hub.verify_token"];
  const token = typeof rawToken === "string" ? rawToken.trim() : rawToken;
  const challenge = params["hub.challenge"];
  if (mode !== "subscribe" || !verifyToken || typeof token !== "string" || typeof challenge !== "string") return null;
  const received = Buffer.from(token, "utf8");
  const expected = Buffer.from(verifyToken, "utf8");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
  return challenge;
}
