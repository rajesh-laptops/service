import { formatBusinessId } from "@lsc/business-rules";
import { COLLECTIONS } from "@lsc/constants";
import type { BusinessSettingsDoc } from "@lsc/shared-types";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import { AppError } from "./errors";
import { db } from "./firebase";
import { businessYear } from "./time";

export type NumberedKind = keyof BusinessSettingsDoc["numbering"] | "customer" | "part" | "dealerOrder" | "refurbishedSale";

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

/** The first sequential Repair ID is RLR-101. */
export const FIRST_REPAIR_NUMBER = 101;

/** Repair IDs: RLR-101, RLR-102, … */
export function formatRepairId(n: number): string {
  return `RLR-${Math.max(Math.trunc(n), FIRST_REPAIR_NUMBER)}`;
}

/**
 * Transactionally reserves the next sequential Repair ID (RLR-101, RLR-102, …).
 * A single counter document serialises concurrent bookings/jobs (Firestore retries contending
 * transactions), and the server-only `repairIds` index guarantees uniqueness even if an ID was
 * set by hand. Earlier IDs (RLR-XXXX-XXXX) stay valid — nothing is renumbered.
 * MUST be called in the read phase of a transaction; call `commit(targetId)` in the write phase.
 * Customer tracking never relies on the ID alone (a signed link or the mobile number is required),
 * so sequential IDs are safe to share.
 */
export async function reserveUniqueRepairId(tx: Transaction, kind: "booking" | "service" = "booking", maxAttempts = 25) {
  const col = db().collection(COLLECTIONS.repairIds);
  const counterRef = db().collection(COLLECTIONS.idCounters).doc("repairId");
  const counter = await tx.get(counterRef);
  let next = Math.max(((counter.data()?.value as number | undefined) ?? 0) + 1, FIRST_REPAIR_NUMBER);
  for (let attempt = 0; attempt < maxAttempts; attempt++, next++) {
    const candidate = formatRepairId(next);
    const ref = col.doc(candidate);
    const snap = await tx.get(ref);
    if (!snap.exists) {
      const value = next;
      return {
        repairId: candidate,
        commit: (targetId: string) => {
          tx.set(counterRef, { kind: "repairId", value, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
          tx.create(ref, { repairId: candidate, kind, targetId, createdAt: FieldValue.serverTimestamp() });
        },
      };
    }
  }
  throw new AppError("INTERNAL", "Could not allocate a unique Repair ID. Please retry.");
}

export const PREFIX_FALLBACK = { customer: "CUS", part: "PRT" } as const;
