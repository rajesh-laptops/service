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
