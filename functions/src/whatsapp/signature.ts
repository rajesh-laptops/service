import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Verify Meta's `X-Hub-Signature-256` header (HMAC-SHA256 of the raw body with the app secret).
 * Constant-time comparison; returns false for any malformed input.
 */
export function verifyMetaSignature(
  rawBody: Buffer,
  header: string | undefined,
  appSecret: string,
): boolean {
  if (!header || !header.startsWith("sha256=") || !appSecret) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  let received: Buffer;
  try {
    received = Buffer.from(header.slice(7), "hex");
  } catch {
    return false;
  }
  return received.length === expected.length && timingSafeEqual(received, expected);
}

/** Handle the GET verification handshake. Returns the challenge to echo, or null to reject. */
export function verifySubscription(
  query: Record<string, unknown>,
  verifyToken: string,
): string | null {
  const mode = query["hub.mode"];
  const token = query["hub.verify_token"];
  const challenge = query["hub.challenge"];
  if (
    mode === "subscribe" &&
    typeof token === "string" &&
    token.length > 0 &&
    token === verifyToken &&
    typeof challenge === "string"
  ) {
    return challenge;
  }
  return null;
}
