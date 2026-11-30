import { AGGREGATE_DOC, COLLECTIONS, type BookingStatus, type ServiceStatus } from "@lsc/constants";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import { db } from "./firebase";
import { businessDateKey } from "./time";

/**
 * Incremental dashboard counters, updated inside the same transaction as the business change, so
 * the dashboard never scans historical records. `rebuildAggregates` recomputes from scratch.
 */
export const summaryRef = () => db().collection(COLLECTIONS.dashboardAggregates).doc(AGGREGATE_DOC);
export const dailyRef = (dateKey: string) => db().collection(COLLECTIONS.dashboardAggregates).doc(`daily-${dateKey}`);

type Counters = Record<string, unknown>;

export function bumpSummary(tx: Transaction, changes: Counters): void {
  tx.set(summaryRef(), { ...changes, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

export function bookingStatusDelta(from: BookingStatus | null, to: BookingStatus): Counters {
  const byStatus: Record<string, FieldValue> = { [to]: FieldValue.increment(1) };
  if (from) byStatus[from] = FieldValue.increment(-1);
  return { bookingsByStatus: byStatus };
}

export function serviceStatusDelta(from: ServiceStatus | null, to: ServiceStatus): Counters {
  const byStatus: Record<string, FieldValue> = { [to]: FieldValue.increment(1) };
  if (from) byStatus[from] = FieldValue.increment(-1);
  return { servicesByStatus: byStatus };
}

export function bumpDaily(tx: Transaction, changes: Record<string, number>, date: Date = new Date()): void {
  const key = businessDateKey(date);
  const data: Record<string, unknown> = { date: key };
  for (const [k, v] of Object.entries(changes)) data[k] = FieldValue.increment(v);
  tx.set(dailyRef(key), data, { merge: true });
}

export const inc = (n: number) => FieldValue.increment(n);
