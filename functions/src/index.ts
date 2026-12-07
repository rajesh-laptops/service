/**
 * Cloud Functions (2nd gen): the event-driven half of the backend. Request/response commands are
 * served by the Next.js API (`/api/commands/*`); both call the same `@lsc/server` modules.
 */
import { setGlobalOptions } from "firebase-functions/v2";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import {
  autoCheckInAttendance,
  deliverPushForNotification,
  sendAttendanceReminders,
  enqueueApprovalReminders,
  ensureMediaLifecycle,
  getAppSecret,
  getVerifyToken,
  markWebhookVerified,
  processNotificationJob,
  processWhatsAppWebhook,
  rebuildDashboardAggregates,
  sweepNotificationJobs,
  syncGoogleReviews,
  verifyMetaSignature,
  verifySubscription,
} from "@lsc/server";
import { exposeGbpParams, exposeParams, GBP_CLIENT_SECRET, GBP_REFRESH_TOKEN, REGION, WHATSAPP_SECRETS } from "./config";

setGlobalOptions({ region: REGION, maxInstances: 10 });

/** Meta WhatsApp webhook: GET verification handshake and signed POST event delivery. */
export const whatsappWebhook = onRequest({ secrets: WHATSAPP_SECRETS, invoker: "public" }, async (req, res) => {
  exposeParams();
  if (req.method === "GET") {
    const challenge = verifySubscription(req.query as Record<string, string>, getVerifyToken());
    if (challenge === null) {
      logger.warn("whatsapp.verify.rejected");
      res.status(403).send("Forbidden");
      return;
    }
    await markWebhookVerified().catch((error: unknown) => logger.error("whatsapp.verify.persist_failed", { error }));
    res.status(200).type("text/plain").send(challenge);
    return;
  }
  if (req.method !== "POST") {
    res.status(405).send("Method not allowed");
    return;
  }
  if (!verifyMetaSignature(req.rawBody, req.get("x-hub-signature-256") ?? null, getAppSecret())) {
    logger.warn("whatsapp.signature.invalid");
    res.status(401).send("Invalid signature");
    return;
  }
  try {
    const result = await processWhatsAppWebhook(JSON.parse(req.rawBody.toString("utf8")) as never);
    logger.info("whatsapp.event.processed", result);
    res.status(200).send("OK");
  } catch (error) {
    // Processing is idempotent; a 500 lets Meta retry safely.
    logger.error("whatsapp.event.failed", { error });
    res.status(500).send("Error");
  }
});

/** Deliver each notification as soon as the business transaction commits it to the outbox. */
export const onNotificationJobCreated = onDocumentCreated({ document: "notificationJobs/{jobId}", secrets: WHATSAPP_SECRETS, retry: false }, async (event) => {
  exposeParams();
  const outcome = await processNotificationJob(event.params.jobId);
  logger.info("notification.processed", { jobId: event.params.jobId, outcome });
});

/**
 * Web push for in-app notifications (admin, staff, dealer devices). Catches notifications created
 * outside the command API (webhooks, schedules). Claimed per notification, so it never duplicates
 * the push the Next.js command path may already have sent.
 */
export const onInAppNotificationCreated = onDocumentCreated({ document: "notifications/{id}", retry: false }, async (event) => {
  const outcome = await deliverPushForNotification(event.params.id);
  logger.info("push.delivered", { id: event.params.id, ...outcome });
});

/** 10:00 IST daily: check-in reminder to staff (Sundays, holidays and configured weekly offs are skipped inside). */
export const attendanceReminder = onSchedule({ schedule: "0 10 * * *", timeZone: "Asia/Kolkata" }, async () => {
  logger.info("attendance.reminder", await sendAttendanceReminders());
});

/** 11:00 IST daily (working days only, checked inside): automatic attendance for staff who haven't checked in (no duplicates). */
export const attendanceAutoCheckIn = onSchedule({ schedule: "0 11 * * *", timeZone: "Asia/Kolkata" }, async () => {
  logger.info("attendance.auto_checkin", await autoCheckInAttendance());
});

/** Retries failed jobs with backoff and recovers jobs whose processing lease expired. */
export const sweepNotifications = onSchedule({ schedule: "every 5 minutes", timeZone: "Asia/Kolkata", secrets: WHATSAPP_SECRETS }, async () => {
  exposeParams();
  const result = await sweepNotificationJobs(100);
  logger.info("notification.sweep", result);
});

/** Daily reminder for estimates still awaiting the customer's decision after 24 hours. */
export const approvalReminders = onSchedule({ schedule: "0 11 * * *", timeZone: "Asia/Kolkata" }, async () => {
  const queued = await enqueueApprovalReminders();
  logger.info("approval.reminders", { queued });
});

/** Nightly reconciliation of the incrementally maintained dashboard counters. */
export const rebuildAggregates = onSchedule({ schedule: "30 2 * * *", timeZone: "Asia/Kolkata", timeoutSeconds: 540 }, async () => {
  await rebuildDashboardAggregates(null);
  logger.info("aggregates.rebuilt");
});

/** Daily Google Business Profile review sync (skipped with a logged reason until GBP_* is configured). */
export const syncReviews = onSchedule({ schedule: "15 6 * * *", timeZone: "Asia/Kolkata", secrets: [GBP_CLIENT_SECRET, GBP_REFRESH_TOKEN] }, async () => {
  exposeGbpParams();
  try {
    const r = await syncGoogleReviews(null);
    logger.info("reviews.synced", r);
  } catch (error) {
    logger.warn("reviews.sync_skipped", { error: error instanceof Error ? error.message : String(error) });
  }
});

/** Daily: keep the Firebase Storage rule that deletes attendance selfies after 30 days. */
export const storageMaintenance = onSchedule({ schedule: "45 3 * * *", timeZone: "Asia/Kolkata" }, async () => {
  const r = await ensureMediaLifecycle();
  if (r.ok) logger.info("storage.lifecycle", r);
  else logger.warn("storage.lifecycle_failed", r);
});

/** Liveness probe for monitoring. */
export const health = onRequest({ invoker: "public" }, (_req, res) => {
  res.json({ ok: true, service: "functions", time: new Date().toISOString() });
});
