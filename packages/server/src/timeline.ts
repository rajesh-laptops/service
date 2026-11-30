import { COLLECTIONS, type ServiceStatus, type TimelineVisibility } from "@lsc/constants";
import type { Actor, TimelineEvent } from "@lsc/shared-types";
import { FieldValue, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { db } from "./firebase";

export function serviceRef(serviceId: string): DocumentReference {
  return db().collection(COLLECTIONS.serviceJobs).doc(serviceId);
}

/** Append an immutable timeline event (sub-collection; never an unbounded array). Returns its id. */
export function addTimeline(
  tx: Transaction,
  job: { id: string; customerId: string; dealerId: string | null },
  e: { type: TimelineEvent["type"]; message: string; visibility: TimelineVisibility; actor: Actor; fromStatus?: ServiceStatus | null; toStatus?: ServiceStatus | null; attachments?: string[] },
): string {
  const ref = serviceRef(job.id).collection(COLLECTIONS.serviceTimeline).doc();
  tx.create(ref, {
    id: ref.id,
    serviceId: job.id,
    customerId: job.customerId,
    dealerId: job.dealerId,
    type: e.type,
    fromStatus: e.fromStatus ?? null,
    toStatus: e.toStatus ?? null,
    message: e.message,
    visibility: e.visibility,
    attachments: e.attachments ?? [],
    actor: e.actor,
    at: FieldValue.serverTimestamp(),
  });
  return ref.id;
}
