import { COLLECTIONS } from "@lsc/constants";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import { db } from "../firebase";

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
