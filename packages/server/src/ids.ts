import { formatBusinessId } from "@lsc/business-rules";
import { COLLECTIONS } from "@lsc/constants";
import type { BusinessSettingsDoc } from "@lsc/shared-types";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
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

export const PREFIX_FALLBACK = { customer: "CUS", part: "PRT" } as const;
