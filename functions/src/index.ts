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
  autoCloseAttendance,
  deliverPushForNotification,
  sendAttendanceReminders,
  ensureMediaLifecycle,
  rebuildDashboardAggregates,
  syncGoogleReviews,
} from "@lsc/server";
import { exposeGbpParams, GBP_CLIENT_SECRET, GBP_REFRESH_TOKEN, REGION } from "./config";

setGlobalOptions({ region: REGION, maxInstances: 10 });

/**
 * Web push for in-app notifications (admin, staff, dealer devices). Catches notifications created
 * outside the command API (schedules). Claimed per notification, so it never duplicates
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

/** 22:15 IST daily: close any open attendance sessions at the configured shift end time (idempotent). */
export const attendanceAutoClose = onSchedule({ schedule: "15 22 * * *", timeZone: "Asia/Kolkata" }, async () => {
  logger.info("attendance.auto_close", await autoCloseAttendance());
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
