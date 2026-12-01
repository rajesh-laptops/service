import { createHash, randomBytes } from "node:crypto";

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
