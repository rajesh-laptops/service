import { COLLECTIONS } from "@lsc/constants";
import { Timestamp } from "firebase-admin/firestore";
import { sha256 } from "./crypto";
import { AppError } from "./errors";
import { db } from "./firebase";

/**
 * Fixed-window rate limiter stored in Firestore (works across server instances).
 * Used for public endpoints (booking, tracking, invitations) and abuse-prone actions.
 */
export async function enforceRateLimit(scope: string, key: string, limit: number, windowSeconds: number): Promise<void> {
  const window = Math.floor(Date.now() / 1000 / windowSeconds);
  const ref = db().collection(COLLECTIONS.rateLimits).doc(sha256(`${scope}|${key}|${window}`).slice(0, 32));
  const count = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const n = ((snap.data()?.count as number | undefined) ?? 0) + 1;
    tx.set(ref, { scope, count: n, expiresAt: Timestamp.fromMillis((window + 2) * windowSeconds * 1000) }, { merge: true });
    return n;
  });
  if (count > limit) throw new AppError("RATE_LIMITED", "Too many requests. Please try again later.");
}

/** Deletes expired rate-limit counter documents in bounded batches (called from scheduled maintenance). */
export async function cleanupExpiredRateLimits(limit = 200): Promise<number> {
  const snap = await db()
    .collection(COLLECTIONS.rateLimits)
    .where("expiresAt", "<=", Timestamp.now())
    .limit(limit)
    .get();
  if (snap.empty) return 0;
  const batch = db().batch();
  for (const doc of snap.docs) batch.delete(doc.ref);
  await batch.commit();
  return snap.size;
}

