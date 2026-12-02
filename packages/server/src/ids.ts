import { formatBusinessId } from "@lsc/business-rules";
import { COLLECTIONS } from "@lsc/constants";
import type { BusinessSettingsDoc } from "@lsc/shared-types";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import { generateRepairId } from "./crypto";
import { AppError } from "./errors";
import { db } from "./firebase";
import { businessYear } from "./time";

export type NumberedKind = keyof BusinessSettingsDoc["numbering"] | "customer" | "part" | "dealerOrder";

/**
 * Concurrency-safe business number allocation. MUST be called in the read phase of a Firestore
 * transaction; call `commit()` in the write phase. Firestore retries the transaction on contention,
 * so two requests can never receive the same sequence. Counters are per kind and year and are
 * never decremented, so numbers are never reused.
 */
export async function reserveNumber(tx: Transaction, kind: NumberedKind, prefix: string, now = new Date()) {
  const year = businessYear(now);
  const ref = db().collection(COLLECTIONS.idCounters).doc(`${kind}-${year}`);
  const snap = await tx.get(ref);
  const next = ((snap.data()?.value as number | undefined) ?? 0) + 1;
  return {
    code: formatBusinessId(prefix, year, next),
    sequence: next,
    commit: () => tx.set(ref, { kind, year, value: next, updatedAt: FieldValue.serverTimestamp() }, { merge: true }),
  };
}

/**
 * Transactionally reserves an unpredictable, globally unique Repair ID (RLR-XXXX-XXXX)
 * in the server-only `repairIds` index so two concurrent bookings or jobs can never collide.
 * MUST be called in the read phase of a transaction; call `commit(targetId)` in the write phase.
 */
export async function reserveUniqueRepairId(tx: Transaction, kind: "booking" | "service" = "booking", maxAttempts = 8) {
  const col = db().collection(COLLECTIONS.repairIds);
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const candidate = generateRepairId();
    const ref = col.doc(candidate);
    const snap = await tx.get(ref);
    if (!snap.exists) {
      return {
        repairId: candidate,
        commit: (targetId: string) =>
          tx.create(ref, {
            repairId: candidate,
            kind,
            targetId,
            createdAt: FieldValue.serverTimestamp(),
          }),
      };
    }
  }
  throw new AppError("INTERNAL", "Could not allocate a unique Repair ID. Please retry.");
}

export const PREFIX_FALLBACK = { customer: "CUS", part: "PRT" } as const;
