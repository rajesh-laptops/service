import { COLLECTIONS, type Locale, type NotificationEvent } from "@lsc/constants";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import { db } from "../firebase";

export interface NotificationRequest {
  /** Unique per business occurrence (e.g. `${event}:${timelineEventId}`) so retries never duplicate. */
  dedupeKey: string;
  event: NotificationEvent;
  recipientPhone: string | null;
  customerId: string | null;
  serviceId?: string | null;
  bookingId?: string | null;
  locale: Locale;
  variables: Record<string, string>;
}

/**
 * Durable outbox: the job is created in the same transaction as the business change, so a crash
 * after commit can never lose a notification, and a failed send never rolls back business data.
 * Jobs are processed by `processNotificationJob` (inline after commit, by the Firestore trigger in
 * Cloud Functions, and by the scheduled retry sweep).
 */
export function enqueueNotification(tx: Transaction, n: NotificationRequest): string {
  const id = n.dedupeKey.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 150);
  tx.create(db().collection(COLLECTIONS.notificationJobs).doc(id), {
    id,
    event: n.event,
    channel: "whatsapp",
    recipientPhone: n.recipientPhone,
    customerId: n.customerId,
    serviceId: n.serviceId ?? null,
    bookingId: n.bookingId ?? null,
    variables: n.variables,
    locale: n.locale,
    status: "PENDING",
    attempts: 0,
    lastError: null,
    messageId: null,
    createdAt: FieldValue.serverTimestamp(),
    sentAt: null,
    nextAttemptAt: FieldValue.serverTimestamp(),
  });
  return id;
}

/** In-app notification for a specific user or for every admin. */
export function notifyInApp(tx: Transaction, n: { recipientUid?: string; recipientRole?: "admin"; title: string; body: string; link?: string | null }): void {
  const ref = db().collection(COLLECTIONS.notifications).doc();
  tx.create(ref, {
    id: ref.id,
    recipientUid: n.recipientUid ?? null,
    recipientRole: n.recipientRole ?? null,
    title: n.title,
    body: n.body,
    link: n.link ?? null,
    read: false,
    createdAt: FieldValue.serverTimestamp(),
  });
}
