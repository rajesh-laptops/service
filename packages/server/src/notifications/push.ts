import { createHash } from "node:crypto";
import { COLLECTIONS } from "@lsc/constants";
import { FieldValue, Timestamp, type DocumentReference, type DocumentSnapshot, type Query } from "firebase-admin/firestore";
import { getMessaging, type Messaging } from "firebase-admin/messaging";
import type { CommandContext } from "../context";
import { AppError } from "../errors";
import { db, getAdminApp } from "../firebase";

/**
 * Web push for the signed-in roles (admin, staff, dealer) via Firebase Cloud Messaging.
 *
 * - Devices register an FCM token (`registerPushToken`) after the person grants notification
 *   permission; tokens live server-side only in `pushTokens` (clients can never read them).
 * - Every in-app notification (`notifications/{id}`) is delivered as a push exactly once:
 *   a transactional claim (`push.status`) makes the Next.js command path and the Cloud Function
 *   trigger safe to run side by side without duplicates.
 * - Tokens that FCM reports as invalid are deleted automatically.
 * Customers have no accounts, so they are never asked for permission and never get pushes.
 */

const TOKENS = "pushTokens";
const SITE = () => (process.env.PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://laptoprefix.in").replace(/\/+$/, "");
const tokenId = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 40);

export async function registerPushToken(ctx: CommandContext, input: { token: string; userAgent?: string | null }) {
  const c = ctx.caller!;
  const ref = db().collection(TOKENS).doc(tokenId(input.token));
  await ref.set(
    {
      uid: c.uid,
      role: c.role,
      token: input.token,
      userAgent: (input.userAgent ?? "").slice(0, 300) || null,
      updatedAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  return { registered: true };
}

export async function unregisterPushToken(ctx: CommandContext, input: { token: string }) {
  const ref = db().collection(TOKENS).doc(tokenId(input.token));
  const snap = await ref.get();
  if (snap.exists && snap.get("uid") !== ctx.caller!.uid) throw new AppError("NOT_FOUND", "Device not found.");
  if (snap.exists) await ref.delete();
  return { unregistered: true };
}

/** Number of registered devices for the caller (shown in the notification settings banner). */
export async function myPushDevices(ctx: CommandContext) {
  const snap = await db().collection(TOKENS).where("uid", "==", ctx.caller!.uid).get();
  return { devices: snap.size };
}

/**
 * FCM client on HTTP/1.1. The default HTTP/2 transport keeps a session open after sending, which
 * on serverless can keep a job running until the platform time limit (the 10 AM attendance
 * reminder timed out this way); firebase-admin itself marks HTTP/2 as less stable.
 */
const MSG_KEY = Symbol.for("lsc.server.messaging");
function messaging(): Messaging {
  const g = globalThis as typeof globalThis & { [MSG_KEY]?: Messaging };
  if (!g[MSG_KEY]) {
    const m = getMessaging(getAdminApp());
    try {
      m.enableLegacyHttpTransport();
    } catch {
      /* option removed in a future firebase-admin: default transport is used */
    }
    g[MSG_KEY] = m;
  }
  return g[MSG_KEY];
}

async function claim(ref: DocumentReference): Promise<DocumentSnapshot | null> {
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("push.status")) return null;
    tx.update(ref, { "push.status": "sending", "push.claimedAt": FieldValue.serverTimestamp() });
    return snap;
  });
}

/** Deliver one in-app notification as a web push to every registered device of its recipients. */
export async function deliverPushForNotification(notificationId: string): Promise<{ sent: number; failed: number; skipped?: boolean }> {
  const ref = db().collection(COLLECTIONS.notifications).doc(notificationId);
  const snap = await claim(ref);
  if (!snap) return { sent: 0, failed: 0, skipped: true };

  const recipientUid = snap.get("recipientUid") as string | null;
  const recipientRole = snap.get("recipientRole") as string | null;
  let q: Query = db().collection(TOKENS);
  if (recipientUid) q = q.where("uid", "==", recipientUid);
  else if (recipientRole === "admin") q = q.where("role", "==", "admin");
  else {
    await ref.update({ "push.status": "no_recipient" });
    return { sent: 0, failed: 0 };
  }
  const tokens = await q.limit(500).get();
  if (tokens.empty) {
    await ref.update({ "push.status": "no_devices", "push.sentAt": FieldValue.serverTimestamp() });
    return { sent: 0, failed: 0 };
  }

  const title = String(snap.get("title") ?? "Rajesh Laptop Repairs").slice(0, 120);
  const body = String(snap.get("body") ?? "").slice(0, 300);
  const rawLink = (snap.get("link") as string | null) ?? null;
  const link = rawLink ? (rawLink.startsWith("http") ? rawLink : `${SITE()}${rawLink.startsWith("/") ? "" : "/"}${rawLink}`) : `${SITE()}/`;

  const list = tokens.docs.map((d) => ({ ref: d.ref, token: String(d.get("token")) }));
  const res = await messaging().sendEachForMulticast({
    tokens: list.map((t) => t.token),
    data: { id: notificationId, title, body, link },
    webpush: {
      headers: { Urgency: "high", TTL: "86400" },
      fcmOptions: { link },
    },
  });
  const stale = res.responses
    .map((r, i) => (!r.success && /registration-token-not-registered|invalid-registration-token|invalid-argument/.test(r.error?.code ?? "") ? list[i] : null))
    .filter((x): x is (typeof list)[number] => !!x);
  await Promise.all(stale.map((t) => t.ref.delete().catch(() => undefined)));
  await ref.update({
    "push.status": res.successCount > 0 ? "sent" : "failed",
    "push.sent": res.successCount,
    "push.failed": res.failureCount,
    "push.sentAt": FieldValue.serverTimestamp(),
  });
  return { sent: res.successCount, failed: res.failureCount };
}

/** After a command: push every in-app notification it created (claimed, so never twice). */
export async function deliverRecentPushes(sinceMs: number): Promise<void> {
  const since = Timestamp.fromMillis(sinceMs - 2000);
  const snap = await db().collection(COLLECTIONS.notifications).where("createdAt", ">=", since).orderBy("createdAt", "asc").limit(25).get();
  const pending = snap.docs.filter((d) => !d.get("push.status"));
  // Never hold up the user's request for long if the push service is slow.
  await Promise.race([Promise.all(pending.map((d) => deliverPushForNotification(d.id).catch(() => undefined))), new Promise((r) => setTimeout(r, 8_000).unref?.())]);
}
