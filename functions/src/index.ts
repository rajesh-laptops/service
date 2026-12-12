/**
 * Cloud Functions (2nd gen): the event-driven half of the backend. Request/response commands are
 * served by the Next.js API (`/api/commands/*`); both call the same `@lsc/server` modules.
 */
import { setGlobalOptions } from "firebase-functions/v2";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import {
  autoCheckInAttendance,
  autoCloseAttendance,
  deliverPushForNotification,
  sendAttendanceReminders,
  ensureMediaLifecycle,
} from "@lsc/server";
import { REGION } from "./config";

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

/*
 * Removed to cut duplicate work and cost (the Vercel cron jobs already run these once a day):
 *  - rebuildAggregates  → /api/cron/rebuild-aggregates (a full re-count; running it twice doubled the reads)
 *  - syncReviews        → /api/cron/sync-reviews (the Google connection lives in the website settings)
 *  - health             → /api/health on the website
 * The attendance schedules stay here as an on-time backup, because Vercel's free cron may run up to an hour late.
 */

/** Daily: keep the Firebase Storage rule that deletes attendance selfies after 30 days. */
export const storageMaintenance = onSchedule({ schedule: "45 3 * * *", timeZone: "Asia/Kolkata" }, async () => {
  const r = await ensureMediaLifecycle();
  if (r.ok) logger.info("storage.lifecycle", r);
  else logger.warn("storage.lifecycle_failed", r);
});
