import { addDays, CHECK_IN_CUTOFF, CHECK_IN_CUTOFF_MIN, computeAttendance, dateKeysBetween, holidayOn, isWorkingDay, onApprovedLeave, parseClock, resolveAttendancePolicy } from "@lsc/business-rules";
import { COLLECTIONS } from "@lsc/constants";
import type { AttendanceCorrectionEntry, AttendanceCorrectionSnapshot, AttendancePolicySnapshot, AttendanceStatusOverride, BusinessSettingsDoc } from "@lsc/shared-types";
import { attendanceAbsentSchema, attendanceCorrectionSchema, checkInSchema, lateArrivalDecisionSchema, lateArrivalRequestSchema, leaveDecisionSchema, leaveRequestSchema, mediaObjectPath, type z } from "@lsc/validation";
import { FieldValue, Timestamp, type DocumentSnapshot } from "firebase-admin/firestore";
import { writeAudit, writeAuditNow } from "../audit";
import { actorOf, SYSTEM_ACTOR, type CommandContext } from "../context";
import { AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { deliverPushForNotification } from "../notifications/push";
import { getSettings } from "../settings";
import { businessDateKey, businessMinuteOfDay, istInstant } from "../time";

const attendance = () => db().collection(COLLECTIONS.attendance);

function staffOnly(ctx: CommandContext) {
  const c = ctx.caller!;
  if (c.role !== "staff" && c.role !== "admin") throw forbidden();
  return c;
}

const SHIFT_END_DEFAULT = "22:00";

function policySnapshotOf(settings: BusinessSettingsDoc): AttendancePolicySnapshot {
  const policy = resolveAttendancePolicy(settings.attendance, settings.holidays ?? []);
  return {
    shiftStart: settings.attendance.shiftStart ?? "10:00",
    shiftEnd: settings.attendance.shiftEnd ?? SHIFT_END_DEFAULT,
    graceMinutes: policy.graceMinutes,
    earlyLeaveGraceMinutes: policy.earlyLeaveGraceMinutes,
    halfDayBelowHours: Math.round((policy.halfDayBelowMinutes / 60) * 100) / 100,
  };
}

function tsToIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof (value as { toDate?: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

function correctionSnapshotFromDoc(snap: DocumentSnapshot): AttendanceCorrectionSnapshot | null {
  if (!snap.exists) return null;
  const rawOverride = snap.get("statusOverride") as AttendanceStatusOverride | null | undefined;
  return {
    checkInAt: tsToIso(snap.get("checkInAt")),
    checkOutAt: tsToIso(snap.get("checkOutAt")),
    workedMinutes: Number(snap.get("workedMinutes") ?? 0),
    statusOverride: rawOverride ?? null,
  };
}

function preserveOriginalRecord(snap: DocumentSnapshot) {
  if (!snap.exists) return null;
  const existing = snap.get("originalRecord");
  if (existing !== undefined) return existing;
  return {
    checkInAt: snap.get("checkInAt") ?? null,
    checkOutAt: snap.get("checkOutAt") ?? null,
    workedMinutes: Number(snap.get("workedMinutes") ?? 0),
    verification: (snap.get("verification") as "photo_blink" | "photo" | "none" | undefined) ?? "none",
    checkInMethod: (snap.get("checkInMethod") as "staff" | "auto" | "admin" | null | undefined) ?? null,
    checkOutMethod: (snap.get("checkOutMethod") as "staff" | "auto" | "admin" | null | undefined) ?? null,
  };
}

function appendCorrectionHistory(snap: DocumentSnapshot, entry: AttendanceCorrectionEntry): AttendanceCorrectionEntry[] {
  const prev = snap.exists && Array.isArray(snap.get("correctionHistory")) ? (snap.get("correctionHistory") as AttendanceCorrectionEntry[]) : [];
  return [...prev, entry].slice(-25);
}

function isOwnAttendancePhoto(photoUrl: string, uid: string, date: string): boolean {
  const normalized = mediaObjectPath(photoUrl).replace(/^\/+/, "");
  const expectedPrefix = `attendance/${uid}/${date}/`;
  const idx = normalized.indexOf(expectedPrefix);
  if (idx === -1) return false;
  if (idx > 0 && normalized[idx - 1] !== "/") return false;
  const remainder = normalized.slice(idx + expectedPrefix.length);
  return remainder.length > 0 && !remainder.includes("/");
}

/**
 * Check-in uses the server clock (never the device clock). One record per staff per business day.
 * Evidence: the selfie URL must be this staff member's own attendance upload for today. Blink
 * liveness is checked on the device and recorded as such; it is not identity proof (the signed-in
 * account is). Check-in without a photo is allowed (camera problems) but flagged for admin review.
 */
export async function checkIn(ctx: CommandContext, input: z.output<typeof checkInSchema> = {}) {
  const c = staffOnly(ctx);
  const settings = await getSettings();
  const now = new Date();
  const date = businessDateKey(now);
  const shiftEndStr = settings.attendance.shiftEnd ?? SHIFT_END_DEFAULT;
  const shiftEnd = parseClock(shiftEndStr);
  if (businessMinuteOfDay(now) >= shiftEnd) {
    throw new AppError("BUSINESS_RULE", `Working hours ended at ${shiftEndStr}. Check-in is closed for today.`, { rule: "AFTER_HOURS" });
  }
  // 11:00 AM cutoff on working days: after that, today is absent unless the admin approves a late request.
  const policy = resolveAttendancePolicy(settings.attendance, settings.holidays ?? []);
  if (isWorkingDay(date, policy) && businessMinuteOfDay(now) >= CHECK_IN_CUTOFF_MIN) {
    throw new AppError("BUSINESS_RULE", "Check-in closed at 11:00 AM and today is marked absent. If you are coming late, send a late request to the admin.", { rule: "CHECK_IN_CLOSED", expose: true });
  }
  const photoUrl = input?.photoUrl ?? null;
  if (photoUrl && !isOwnAttendancePhoto(photoUrl, c.uid, date)) {
    throw new AppError("VALIDATION_FAILED", "The check-in photo must be taken today on this account.", { rule: "PHOTO_MISMATCH" });
  }
  const verification = photoUrl ? (input?.blinkVerified ? "photo_blink" : "photo") : "none";
  const ref = attendance().doc(`${c.uid}_${date}`);
  const yesterday = addDays(date, -1);
  const yesterdayRef = attendance().doc(`${c.uid}_${yesterday}`);
  const snapshot = policySnapshotOf(settings);
  const result = await db().runTransaction(async (tx) => {
    const [snap, prevSnap] = await Promise.all([tx.get(ref), tx.get(yesterdayRef)]);
    if (snap.exists && snap.get("statusOverride") === "absent") {
      throw new AppError(
        "CONFLICT",
        snap.get("autoAbsent") ? "You were marked absent at 11:00 AM. Send a late request to the admin." : "Today's attendance was marked absent by an administrator. Ask an admin to update it.",
        { rule: "MARKED_ABSENT" },
      );
    }
    // An automatic 11:00 record is upgraded by the person's own check-in (real time + selfie)
    // instead of blocking it; any other existing check-in is a duplicate.
    const upgradingAuto = snap.exists && snap.get("checkInMethod") === "auto" && !snap.get("checkOutAt");
    if (snap.exists && snap.get("checkInAt") && !upgradingAuto) {
      throw new AppError("CONFLICT", "You have already checked in today.", { rule: "ALREADY_CHECKED_IN" });
    }
    // Opportunistically auto-close yesterday's session if it was left open (e.g. missed cron).
    if (prevSnap.exists && prevSnap.get("checkInAt") && !prevSnap.get("checkOutAt") && prevSnap.get("statusOverride") !== "absent") {
      const prevInAt = (prevSnap.get("checkInAt") as Timestamp).toDate();
      const shiftClose = istInstant(yesterday, shiftEndStr);
      const effectiveClose = shiftClose.getTime() < prevInAt.getTime() ? prevInAt : shiftClose;
      const prevWorked = Math.max(0, Math.round((effectiveClose.getTime() - prevInAt.getTime()) / 60000));
      tx.update(yesterdayRef, {
        checkOutAt: Timestamp.fromDate(effectiveClose),
        workedMinutes: prevWorked,
        checkOutMethod: "auto",
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    const { late } = computeAttendance(businessMinuteOfDay(now), null, parseClock(settings.attendance.shiftStart), settings.attendance.graceMinutes);
    tx.set(ref, {
      id: ref.id,
      staffId: c.uid,
      staffName: c.displayName,
      date,
      checkInAt: Timestamp.fromDate(now),
      checkOutAt: null,
      workedMinutes: 0,
      late,
      corrected: false,
      statusOverride: null,
      verification,
      checkInPhotoUrl: photoUrl,
      checkOutMethod: null,
      checkInMethod: "staff",
      policySnapshot: snapshot,
      ...(upgradingAuto ? { autoCheckInAt: snap.get("checkInAt") } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { date, late, verification };
  });
  return result;
}

export async function checkOut(ctx: CommandContext) {
  const c = staffOnly(ctx);
  const now = new Date();
  const date = businessDateKey(now);
  const ref = attendance().doc(`${c.uid}_${date}`);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists && snap.get("statusOverride") === "absent") {
      throw new AppError("BUSINESS_RULE", "Today's attendance was marked absent by an administrator.", { rule: "MARKED_ABSENT" });
    }
    if (!snap.exists || !snap.get("checkInAt")) throw new AppError("BUSINESS_RULE", "Check in before checking out.", { rule: "NOT_CHECKED_IN" });
    if (snap.get("checkOutAt")) {
      const auto = snap.get("checkOutMethod") === "auto";
      throw new AppError("CONFLICT", auto ? "Today's session was closed automatically at the end of working hours." : "You have already checked out today.", { rule: auto ? "AUTO_CHECKED_OUT" : "ALREADY_CHECKED_OUT" });
    }
    const inAt = (snap.get("checkInAt") as Timestamp).toDate();
    const worked = Math.max(0, Math.round((now.getTime() - inAt.getTime()) / 60000));
    tx.update(ref, { checkOutAt: Timestamp.fromDate(now), workedMinutes: worked, checkOutMethod: "staff", updatedAt: FieldValue.serverTimestamp() });
    return { date, workedMinutes: worked };
  });
}

/**
 * Scheduled close at the end of working hours (default 22:00 IST). Every session still open on
 * `asOf`'s date or earlier is closed at that day's shift end — never at the time the job happens to
 * run — and recorded as an automatic checkout, separate from staff and admin checkouts.
 * Idempotent: each record is updated in its own transaction only while checkOutAt is still empty.
 */
export async function autoCloseAttendance(asOf: Date = new Date()): Promise<{ closed: number; dates: string[] }> {
  const settings = await getSettings();
  const shiftEnd = settings.attendance.shiftEnd ?? SHIFT_END_DEFAULT;
  const today = businessDateKey(asOf);
  const todayClosed = businessMinuteOfDay(asOf) >= parseClock(shiftEnd);
  const open = await attendance().where("checkOutAt", "==", null).limit(500).get();
  let closed = 0;
  const dates = new Set<string>();
  for (const d of open.docs) {
    const date = d.get("date") as string;
    if (!date || date > today || (date === today && !todayClosed)) continue;
    if (d.get("statusOverride") === "absent") continue;
    const shiftCloseAt = istInstant(date, shiftEnd);
    const did = await db().runTransaction(async (tx) => {
      const snap = await tx.get(d.ref);
      if (!snap.exists || snap.get("checkOutAt") || !snap.get("checkInAt") || snap.get("statusOverride") === "absent") return false;
      const inAt = (snap.get("checkInAt") as Timestamp).toDate();
      // Never write a check-out earlier than check-in (e.g., an admin-corrected late check-in).
      const effectiveCloseAt = shiftCloseAt.getTime() < inAt.getTime() ? inAt : shiftCloseAt;
      const worked = Math.max(0, Math.round((effectiveCloseAt.getTime() - inAt.getTime()) / 60000));
      tx.update(d.ref, { checkOutAt: Timestamp.fromDate(effectiveCloseAt), workedMinutes: worked, checkOutMethod: "auto", updatedAt: FieldValue.serverTimestamp() });
      return true;
    });
    if (did) {
      closed++;
      dates.add(date);
    }
  }
  if (closed) {
    await writeAuditNow({ action: "attendance.auto_checkout", actor: SYSTEM_ACTOR, targetType: "attendance", targetId: null, summary: `${closed} open attendance session(s) closed automatically at ${shiftEnd} IST`, requestId: "system" });
  }
  return { closed, dates: [...dates].sort() };
}

/**
 * Admin-only attendance correction with mandatory reason.
 * Preserves the immutable original record, appends to correctionHistory, and writes an audit log entry.
 */
export async function correctAttendance(ctx: CommandContext, input: z.output<typeof attendanceCorrectionSchema>) {
  const c = ctx.caller!;
  if (c.role !== "admin") throw forbidden("Only an admin can correct attendance records.");
  const normalizedOverride: AttendanceStatusOverride | null =
    !input.statusOverride || input.statusOverride === "auto" ? null : input.statusOverride;
  const isAbsent = normalizedOverride === "absent";
  if (!isAbsent && !input.checkIn) {
    throw new AppError("VALIDATION_FAILED", "Check-in time is required unless marking the day absent.", { expose: true });
  }
  if (!isAbsent && input.checkIn && input.checkOut && input.checkOut <= input.checkIn) {
    throw new AppError("VALIDATION_FAILED", `Check-out (${input.checkOut}) must be later than check-in (${input.checkIn}). Choose PM for evening times.`, { expose: true });
  }
  const settings = await getSettings();
  const actor = actorOf(ctx);
  const ref = attendance().doc(`${input.staffId}_${input.date}`);
  const nowIso = new Date().toISOString();
  const currentSnapshot = policySnapshotOf(settings);

  return db().runTransaction(async (tx) => {
    const staff = await tx.get(db().collection(COLLECTIONS.users).doc(input.staffId));
    if (!staff.exists) throw notFound("Staff member");
    const role = staff.get("role") as string | undefined;
    if (role !== "staff" && role !== "admin") {
      throw new AppError("VALIDATION_FAILED", "Attendance records can only be recorded for staff or admin accounts.");
    }
    const before = await tx.get(ref);
    const beforeSnapshot = correctionSnapshotFromDoc(before);
    const originalRecord = preserveOriginalRecord(before);
    const prevCheckInMethod = before.exists ? (before.get("checkInMethod") as "staff" | "auto" | "admin" | null | undefined) : undefined;
    const prevAutoCheckInAt = before.exists ? before.get("autoCheckInAt") : undefined;
    const prevPolicySnapshot = before.exists ? (before.get("policySnapshot") as AttendancePolicySnapshot | null | undefined) : undefined;

    const checkInDate = !isAbsent && input.checkIn ? istInstant(input.date, input.checkIn) : null;
    const checkOutDate = !isAbsent && input.checkOut ? istInstant(input.date, input.checkOut) : null;
    const inMin = !isAbsent && input.checkIn ? parseClock(input.checkIn) : null;
    const outMin = !isAbsent && input.checkOut ? parseClock(input.checkOut) : null;
    const computed =
      inMin !== null
        ? computeAttendance(inMin, outMin, parseClock(settings.attendance.shiftStart), settings.attendance.graceMinutes)
        : { late: false, workedMinutes: 0 };

    const afterSnapshot: AttendanceCorrectionSnapshot = {
      checkInAt: checkInDate ? checkInDate.toISOString() : null,
      checkOutAt: checkOutDate ? checkOutDate.toISOString() : null,
      workedMinutes: computed.workedMinutes,
      statusOverride: normalizedOverride,
    };

    const historyEntry: AttendanceCorrectionEntry = {
      correctedAt: nowIso,
      correctedByUid: actor.uid,
      correctedByName: actor.name,
      reason: input.reason,
      before: beforeSnapshot,
      after: afterSnapshot,
    };

    const staffName = (staff.get("displayName") as string) ?? (before.get("staffName") as string) ?? "";
    const data = {
      id: ref.id,
      staffId: input.staffId,
      staffName,
      date: input.date,
      checkInAt: checkInDate ? Timestamp.fromDate(checkInDate) : null,
      checkOutAt: checkOutDate ? Timestamp.fromDate(checkOutDate) : null,
      workedMinutes: computed.workedMinutes,
      late: computed.late,
      corrected: true,
      statusOverride: normalizedOverride,
      correctionReason: input.reason,
      correctedBy: { uid: actor.uid, name: actor.name },
      correctedAt: FieldValue.serverTimestamp(),
      originalRecord,
      correctionHistory: appendCorrectionHistory(before, historyEntry),
      policySnapshot: prevPolicySnapshot ?? currentSnapshot,
      verification: (before.get("verification") as string | undefined) ?? "none",
      checkInPhotoUrl: (before.get("checkInPhotoUrl") as string | undefined) ?? null,
      checkInMethod: isAbsent ? (prevCheckInMethod ?? "admin") : (prevCheckInMethod ?? "admin"),
      ...(prevAutoCheckInAt ? { autoCheckInAt: prevAutoCheckInAt } : {}),
      checkOutMethod: checkOutDate ? "admin" : null,
      updatedAt: FieldValue.serverTimestamp(),
    };
    tx.set(ref, data);
    writeAudit(tx, {
      action: isAbsent ? "attendance.mark_absent" : "attendance.correct",
      actor,
      targetType: "attendance",
      targetId: ref.id,
      summary: isAbsent
        ? `Marked absent: ${staffName} on ${input.date}`
        : `Attendance corrected for ${staffName} on ${input.date}${normalizedOverride ? ` (${normalizedOverride})` : ""}`,
      before: before.data() ?? null,
      after: { checkIn: isAbsent ? null : input.checkIn ?? null, checkOut: isAbsent ? null : input.checkOut ?? null, statusOverride: normalizedOverride },
      reason: input.reason,
      requestId: ctx.requestId,
    });
    return { id: ref.id, workedMinutes: computed.workedMinutes, late: computed.late, statusOverride: normalizedOverride };
  });
}

export async function requestLeave(ctx: CommandContext, input: z.output<typeof leaveRequestSchema>) {
  const c = staffOnly(ctx);
  const spanDays = dateKeysBetween(input.from, input.to).length;
  if (spanDays > 60) {
    throw new AppError("VALIDATION_FAILED", "Leave requests cannot exceed 60 days per request.", { expose: true });
  }
  const existing = await db().collection(COLLECTIONS.leaveRequests).where("staffId", "==", c.uid).limit(100).get();
  const overlaps = existing.docs.some((d) => {
    const st = d.get("status") as string;
    if (st !== "pending" && st !== "approved") return false;
    const from = d.get("from") as string;
    const to = d.get("to") as string;
    return from <= input.to && to >= input.from;
  });
  if (overlaps) {
    throw new AppError("CONFLICT", "You already have a pending or approved leave request covering those dates.", { rule: "LEAVE_OVERLAP", expose: true });
  }
  const ref = db().collection(COLLECTIONS.leaveRequests).doc();
  const notifRef = db().collection(COLLECTIONS.notifications).doc();
  const batch = db().batch();
  batch.set(ref, {
    id: ref.id,
    staffId: c.uid,
    staffName: c.displayName,
    from: input.from,
    to: input.to,
    reason: input.reason,
    status: "pending",
    decisionNote: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(notifRef, {
    id: notifRef.id,
    recipientUid: null,
    recipientRole: "admin",
    title: `Leave request from ${c.displayName}`,
    body: `${input.from} to ${input.to}: ${input.reason}`,
    link: "/admin/attendance",
    read: false,
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
  return { leaveId: ref.id };
}

export async function decideLeave(ctx: CommandContext, input: z.output<typeof leaveDecisionSchema>) {
  const c = ctx.caller!;
  if (c.role !== "admin" && !(c.role === "staff" && c.permissions.includes("attendance.manage"))) throw forbidden();
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const ref = db().collection(COLLECTIONS.leaveRequests).doc(input.leaveId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Leave request");
    if (snap.get("status") !== "pending") throw new AppError("CONFLICT", "This request was already decided.");
    const staffId = snap.get("staffId") as string;
    if (staffId === c.uid) throw forbidden("You cannot approve your own leave.");
    const from = snap.get("from") as string;
    const to = snap.get("to") as string;
    const note = input.note ?? null;
    tx.update(ref, { status: input.decision, decisionNote: note, decidedBy: actor.uid, updatedAt: FieldValue.serverTimestamp() });
    const notifRef = db().collection(COLLECTIONS.notifications).doc();
    tx.set(notifRef, {
      id: notifRef.id,
      recipientUid: staffId,
      recipientRole: null,
      title: input.decision === "approved" ? "Leave request approved" : "Leave request rejected",
      body: `${from} to ${to}${note ? ` — ${note}` : ""}`,
      link: "/staff/attendance",
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });
    writeAudit(tx, { action: `leave.${input.decision}`, actor, targetType: "leave", targetId: ref.id, summary: `${snap.get("staffName")} ${from}–${to}`, reason: note, requestId: ctx.requestId });
    return { leaveId: ref.id, status: input.decision };
  });
}

/* ------------------------- scheduled attendance (IST) ------------------------- */

/** Active staff who take attendance, minus anyone on approved leave that day. */
async function staffForDay(date: string) {
  // Single-field range query on `to >= date` skips expired historical leaves without needing a composite index.
  const [staff, leaves] = await Promise.all([
    db().collection(COLLECTIONS.staffProfiles).where("status", "==", "active").get(),
    db().collection(COLLECTIONS.leaveRequests).where("to", ">=", date).get(),
  ]);
  const onLeave = new Set(
    leaves.docs
      .filter((l) => onApprovedLeave(date, [l.data() as { from: string; to: string; status: string }]))
      .map((l) => l.get("staffId") as string),
  );
  return staff.docs.map((d) => ({ uid: d.id, name: (d.get("name") as string) ?? "" })).filter((s) => !onLeave.has(s.uid));
}

async function workingDayInfo(asOf: Date) {
  const settings = await getSettings();
  const policy = resolveAttendancePolicy(settings.attendance, settings.holidays ?? []);
  const date = businessDateKey(asOf);
  const [y, m, d] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
  const holiday = holidayOn(date, policy);
  const working = !policy.weeklyOffDays.includes(weekday) && !holiday;
  return { settings, policy, date, working, reason: holiday ? holiday.name : working ? null : "weekly off" };
}

/**
 * 10:00 IST on working days: a friendly reminder (in-app + device push) to every active staff
 * member who hasn't checked in yet. Deterministic notification ids make re-runs harmless.
 */
export async function sendAttendanceReminders(asOf: Date = new Date()): Promise<{ date: string; sent: number; skipped?: string }> {
  const day = await workingDayInfo(asOf);
  if (!day.working) return { date: day.date, sent: 0, skipped: day.reason ?? "not a working day" };
  const [staff, existingSnap] = await Promise.all([
    staffForDay(day.date),
    attendance().where("date", "==", day.date).get(),
  ]);
  const alreadyHandled = new Set(
    existingSnap.docs
      .filter((d) => Boolean(d.get("checkInAt")) || d.get("statusOverride") === "absent")
      .map((d) => d.get("staffId") as string),
  );
  // Create all reminders at once (deterministic ids: a re-run never duplicates), then try the
  // phone pushes with a time limit. A slow push service must never hang this job (it used to run
  // into the 300 s limit); any push not sent here is still delivered by the notification trigger.
  const todo = staff.filter((s) => !alreadyHandled.has(s.uid));
  const created = await Promise.all(
    todo.map(async (s) => {
      const ref = db().collection(COLLECTIONS.notifications).doc(`att-remind-${day.date}-${s.uid}`);
      const ok = await ref
        .create({
          id: ref.id,
          recipientUid: s.uid,
          recipientRole: null,
          title: "Good morning — please check in",
          body: `Hi ${s.name.split(" ")[0] || "there"}, please check in for today. Check-in closes at 11:00 AM — after that you'll be marked absent for today.`,
          link: "/staff/attendance",
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        })
        .then(() => true)
        .catch(() => false); // already sent today
      return ok ? ref.id : null;
    }),
  );
  const ids = created.filter((x): x is string => !!x);
  await withTimeout(Promise.all(ids.map((id) => deliverPushForNotification(id).catch(() => undefined))), 20_000);
  const sent = ids.length;
  return { date: day.date, sent };
}

/**
 * 11:00 IST on working days: every active staff member who hasn't checked in (and isn't on approved
 * leave) is marked ABSENT for the day, and check-in closes. No app needs to be open. One record per
 * person per day (deterministic id + transaction); anyone who checked in, or whose day the admin
 * already set, is never touched. A late arrival is handled by a late request the admin approves.
 */
export async function autoMarkAbsentAttendance(asOf: Date = new Date()): Promise<{ date: string; markedAbsent: number; skipped?: string }> {
  const day = await workingDayInfo(asOf);
  if (!day.working) return { date: day.date, markedAbsent: 0, skipped: day.reason ?? "not a working day" };
  if (businessMinuteOfDay(asOf) < CHECK_IN_CUTOFF_MIN) return { date: day.date, markedAbsent: 0, skipped: "before 11:00" };
  const [staff, existingSnap] = await Promise.all([
    staffForDay(day.date),
    attendance().where("date", "==", day.date).get(),
  ]);
  const alreadyHandled = new Set(
    existingSnap.docs
      .filter((d) => Boolean(d.get("checkInAt")) || Boolean(d.get("statusOverride")))
      .map((d) => d.get("staffId") as string),
  );
  const snapshot = policySnapshotOf(day.settings);
  const todo = staff.filter((s) => !alreadyHandled.has(s.uid));
  // In parallel: each person is a small independent transaction (keeps the job well inside its time limit).
  const marked = (
    await Promise.all(
      todo.map(async (s) => {
        const ref = attendance().doc(`${s.uid}_${day.date}`);
        const did = await db()
          .runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            if (snap.exists && (snap.get("checkInAt") || snap.get("statusOverride"))) return false;
            tx.set(ref, {
              id: ref.id,
              staffId: s.uid,
              staffName: s.name,
              date: day.date,
              checkInAt: null,
              checkOutAt: null,
              workedMinutes: 0,
              late: false,
              corrected: false,
              statusOverride: "absent",
              autoAbsent: true,
              absentReason: `Not checked in by ${CHECK_IN_CUTOFF} AM`,
              verification: "none",
              checkInPhotoUrl: null,
              checkOutMethod: null,
              checkInMethod: null,
              policySnapshot: snapshot,
              updatedAt: FieldValue.serverTimestamp(),
            });
            return true;
          })
          .catch(() => false);
        return did ? s : null;
      }),
    )
  ).filter((x): x is { uid: string; name: string } => !!x);

  // Personal message (in-app + phone) to everyone marked absent. Deterministic id: never sent twice.
  const ids = (
    await Promise.all(
      marked.map(async (s) => {
        const ref = db().collection(COLLECTIONS.notifications).doc(`att-absent-${day.date}-${s.uid}`);
        const first = s.name.trim().split(/\s+/)[0] || "there";
        const ok = await ref
          .create({
            id: ref.id,
            recipientUid: s.uid,
            recipientRole: null,
            title: `${first}, you're marked absent today`,
            body: `Hi ${first}, you didn't check in by 11:00 AM, so today is marked absent. Coming late? Open Attendance and send a late request — the admin can approve it.`,
            link: "/staff/attendance",
            read: false,
            createdAt: FieldValue.serverTimestamp(),
          })
          .then(() => true)
          .catch(() => false);
        return ok ? ref.id : null;
      }),
    )
  ).filter((x): x is string => !!x);
  await withTimeout(Promise.all(ids.map((id) => deliverPushForNotification(id).catch(() => undefined))), 20_000);
  if (marked.length) {
    await writeAuditNow({ action: "attendance.auto_absent", actor: SYSTEM_ACTOR, targetType: "attendance", targetId: null, summary: `${marked.length} staff marked absent (not checked in by 11:00 IST) on ${day.date}: ${marked.map((m) => m.name).join(", ")}`.slice(0, 500), requestId: "system" });
  }
  return { date: day.date, markedAbsent: marked.length };
}

/** Kept for the existing 11:00 schedule (Vercel cron + Cloud Function) — now marks absent. */
export const autoCheckInAttendance = autoMarkAbsentAttendance;

/* ----------------------------- late arrival requests ----------------------------- */

const lateRequests = () => db().collection(COLLECTIONS.lateRequests);

/**
 * Staff: after the 11:00 AM cutoff (or once marked absent), ask the admin to accept a late arrival
 * for today. One request per person per day; a rejected request can be sent again.
 */
export async function requestLateArrival(ctx: CommandContext, input: z.output<typeof lateArrivalRequestSchema>) {
  const c = staffOnly(ctx);
  const now = new Date();
  const date = businessDateKey(now);
  const att = await attendance().doc(`${c.uid}_${date}`).get();
  if (att.exists && att.get("checkInAt") && att.get("statusOverride") !== "absent") {
    throw new AppError("CONFLICT", "You have already checked in today.", { rule: "ALREADY_CHECKED_IN", expose: true });
  }
  const ref = lateRequests().doc(`${c.uid}_${date}`);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const status = snap.exists ? (snap.get("status") as string) : null;
    if (status === "pending") throw new AppError("CONFLICT", "Your late request for today is already waiting for the admin.", { rule: "LATE_PENDING", expose: true });
    if (status === "approved") throw new AppError("CONFLICT", "Your late arrival for today was already approved.", { rule: "LATE_APPROVED", expose: true });
    tx.set(ref, {
      id: ref.id,
      staffId: c.uid,
      staffName: c.displayName,
      date,
      expectedTime: input.expectedTime,
      reason: input.reason,
      status: "pending",
      decisionNote: null,
      approvedCheckIn: null,
      decidedBy: null,
      decidedByName: null,
      previousDecisionNote: snap.exists ? ((snap.get("decisionNote") as string | null) ?? null) : null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    const notifRef = db().collection(COLLECTIONS.notifications).doc();
    tx.set(notifRef, {
      id: notifRef.id,
      recipientUid: null,
      recipientRole: "admin",
      title: `Late request from ${c.displayName}`,
      body: `Arriving at ${input.expectedTime} today: ${input.reason}`,
      link: "/admin/attendance",
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });
    writeAudit(tx, { action: "attendance.late_request", actor: actorOf(ctx), targetType: "lateRequest", targetId: ref.id, summary: `${c.displayName} — late arrival ${date} at ${input.expectedTime}`, reason: input.reason, requestId: ctx.requestId });
  });
  return { requestId: ref.id };
}

/**
 * Admin: approve a late arrival (adds today's attendance from the arrival time, replacing the
 * automatic absent mark, with the full correction history) or reject it with a note.
 */
export async function decideLateArrival(ctx: CommandContext, input: z.output<typeof lateArrivalDecisionSchema>) {
  const c = ctx.caller!;
  if (c.role !== "admin") throw forbidden("Only an admin can decide late requests.");
  const ref = lateRequests().doc(input.requestId);
  const snap = await ref.get();
  if (!snap.exists) throw notFound("Late request");
  if (snap.get("status") !== "pending") throw new AppError("CONFLICT", "This request was already decided.", { expose: true });
  const staffId = snap.get("staffId") as string;
  const date = snap.get("date") as string;
  const staffName = (snap.get("staffName") as string) ?? "";
  const note = input.note ?? null;
  const actor = actorOf(ctx);
  let checkIn: string | null = null;

  if (input.decision === "approved") {
    checkIn = input.checkIn ?? (snap.get("expectedTime") as string);
    await correctAttendance(ctx, {
      staffId,
      date,
      checkIn,
      statusOverride: "auto",
      reason: `Late arrival approved (${checkIn})${note ? ` — ${note}` : ""}. Staff reason: ${snap.get("reason") as string}`.slice(0, 300),
    });
    await attendance().doc(`${staffId}_${date}`).update({ lateRequestId: ref.id, lateApproved: true, autoAbsent: false });
  }

  await db().runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (cur.get("status") !== "pending") throw new AppError("CONFLICT", "This request was already decided.", { expose: true });
    tx.update(ref, { status: input.decision, decisionNote: note, approvedCheckIn: checkIn, decidedBy: actor.uid, decidedByName: actor.name, decidedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    const notifRef = db().collection(COLLECTIONS.notifications).doc();
    tx.set(notifRef, {
      id: notifRef.id,
      recipientUid: staffId,
      recipientRole: null,
      title: input.decision === "approved" ? "Late arrival approved" : "Late request not approved",
      body:
        input.decision === "approved"
          ? `Today's attendance was added from ${checkIn}. Remember to check out when you leave.${note ? ` ${note}` : ""}`
          : `Today stays marked absent.${note ? ` ${note}` : ""}`,
      link: "/staff/attendance",
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });
    writeAudit(tx, { action: `attendance.late_${input.decision}`, actor, targetType: "lateRequest", targetId: ref.id, summary: `${staffName} ${date}${checkIn ? ` from ${checkIn}` : ""}`, reason: note, requestId: ctx.requestId });
  });
  return { requestId: ref.id, status: input.decision, checkIn };
}

/**
 * Admin-only: mark a staff member absent for a date without deleting the original record.
 * Works both when an existing check-in (e.g. auto 11:00) needs to be overridden and when no record
 * exists yet. Preserves originalRecord, appends correctionHistory, and logs to auditLogs.
 */
export async function markAttendanceAbsent(ctx: CommandContext, input: z.output<typeof attendanceAbsentSchema>) {
  return correctAttendance(ctx, {
    staffId: input.staffId,
    date: input.date,
    statusOverride: "absent",
    reason: input.reason,
  });
}

/** Resolve after `ms` even if the promise hasn't (the work may continue in the background). */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  return Promise.race([p, new Promise<undefined>((r) => setTimeout(() => r(undefined), ms).unref?.())]);
}
