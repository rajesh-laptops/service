import { computeAttendance, holidayOn, onApprovedLeave, parseClock, resolveAttendancePolicy } from "@lsc/business-rules";
import { COLLECTIONS } from "@lsc/constants";
import { attendanceAbsentSchema, attendanceCorrectionSchema, checkInSchema, leaveDecisionSchema, leaveRequestSchema, type z } from "@lsc/validation";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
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
  const shiftEnd = parseClock(settings.attendance.shiftEnd ?? SHIFT_END_DEFAULT);
  if (businessMinuteOfDay(now) >= shiftEnd) {
    throw new AppError("BUSINESS_RULE", `Working hours ended at ${settings.attendance.shiftEnd ?? SHIFT_END_DEFAULT}. Check-in is closed for today.`, { rule: "AFTER_HOURS" });
  }
  const photoUrl = input?.photoUrl ?? null;
  if (photoUrl && !photoUrl.includes(`attendance/${c.uid}/${date}`)) {
    throw new AppError("VALIDATION_FAILED", "The check-in photo must be taken today on this account.", { rule: "PHOTO_MISMATCH" });
  }
  const verification = photoUrl ? (input?.blinkVerified ? "photo_blink" : "photo") : "none";
  const ref = attendance().doc(`${c.uid}_${date}`);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    // An automatic 11:00 record is upgraded by the person's own check-in (real time + selfie)
    // instead of blocking it; any other existing check-in is a duplicate.
    const upgradingAuto = snap.exists && snap.get("checkInMethod") === "auto" && !snap.get("checkOutAt");
    if (snap.exists && snap.get("checkInAt") && !upgradingAuto) throw new AppError("CONFLICT", "You have already checked in today.", { rule: "ALREADY_CHECKED_IN" });
    const { late } = computeAttendance(businessMinuteOfDay(now), null, parseClock(settings.attendance.shiftStart), settings.attendance.graceMinutes);
    tx.set(ref, {
      id: ref.id, staffId: c.uid, staffName: c.displayName, date,
      checkInAt: Timestamp.fromDate(now), checkOutAt: null, workedMinutes: 0, late, corrected: false,
      verification, checkInPhotoUrl: photoUrl, checkOutMethod: null, checkInMethod: "staff",
      ...(upgradingAuto ? { autoCheckInAt: snap.get("checkInAt") } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { date, late, verification };
  });
}

export async function checkOut(ctx: CommandContext) {
  const c = staffOnly(ctx);
  const now = new Date();
  const date = businessDateKey(now);
  const ref = attendance().doc(`${c.uid}_${date}`);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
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
    if (date > today || (date === today && !todayClosed)) continue;
    const closeAt = istInstant(date, shiftEnd);
    const did = await db().runTransaction(async (tx) => {
      const snap = await tx.get(d.ref);
      if (!snap.exists || snap.get("checkOutAt") || !snap.get("checkInAt")) return false;
      const inAt = (snap.get("checkInAt") as Timestamp).toDate();
      const worked = Math.max(0, Math.round((closeAt.getTime() - inAt.getTime()) / 60000));
      tx.update(d.ref, { checkOutAt: Timestamp.fromDate(closeAt), workedMinutes: worked, checkOutMethod: "auto", updatedAt: FieldValue.serverTimestamp() });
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

/** Admin correction with mandatory reason; previous values are preserved in the audit log. */
export async function correctAttendance(ctx: CommandContext, input: z.output<typeof attendanceCorrectionSchema>) {
  const c = ctx.caller!;
  if (c.role !== "admin" && !(c.role === "staff" && c.permissions.includes("attendance.manage"))) throw forbidden();
  if (input.checkOut && input.checkOut <= input.checkIn) throw new AppError("VALIDATION_FAILED", `Check-out (${input.checkOut}) must be later than check-in (${input.checkIn}). Choose PM for evening times.`, { expose: true });
  const settings = await getSettings();
  const actor = actorOf(ctx);
  const ref = attendance().doc(`${input.staffId}_${input.date}`);
  return db().runTransaction(async (tx) => {
    const staff = await tx.get(db().collection(COLLECTIONS.users).doc(input.staffId));
    if (!staff.exists) throw notFound("Staff member");
    const before = await tx.get(ref);
    const inMin = parseClock(input.checkIn);
    const outMin = input.checkOut ? parseClock(input.checkOut) : null;
    const { late, workedMinutes } = computeAttendance(inMin, outMin, parseClock(settings.attendance.shiftStart), settings.attendance.graceMinutes);
    const data = {
      id: ref.id,
      staffId: input.staffId,
      staffName: staff.get("displayName") as string,
      date: input.date,
      checkInAt: Timestamp.fromDate(istInstant(input.date, input.checkIn)),
      checkOutAt: input.checkOut ? Timestamp.fromDate(istInstant(input.date, input.checkOut)) : null,
      workedMinutes,
      late,
      corrected: true,
      verification: (before.get("verification") as string | undefined) ?? "none",
      checkInPhotoUrl: (before.get("checkInPhotoUrl") as string | undefined) ?? null,
      checkOutMethod: input.checkOut ? "admin" : null,
      updatedAt: FieldValue.serverTimestamp(),
    };
    tx.set(ref, data);
    writeAudit(tx, { action: "attendance.correct", actor, targetType: "attendance", targetId: ref.id, summary: `Attendance corrected for ${data.staffName} on ${input.date}`, before: before.data() ?? null, after: { checkIn: input.checkIn, checkOut: input.checkOut ?? null }, reason: input.reason, requestId: ctx.requestId });
    return { id: ref.id, workedMinutes, late };
  });
}

export async function requestLeave(ctx: CommandContext, input: z.output<typeof leaveRequestSchema>) {
  const c = staffOnly(ctx);
  const ref = db().collection(COLLECTIONS.leaveRequests).doc();
  await ref.set({ id: ref.id, staffId: c.uid, staffName: c.displayName, from: input.from, to: input.to, reason: input.reason, status: "pending", decisionNote: null, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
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
    if (snap.get("staffId") === c.uid) throw forbidden("You cannot approve your own leave.");
    tx.update(ref, { status: input.decision, decisionNote: input.note ?? null, decidedBy: actor.uid, updatedAt: FieldValue.serverTimestamp() });
    writeAudit(tx, { action: `leave.${input.decision}`, actor, targetType: "leave", targetId: ref.id, summary: `${snap.get("staffName")} ${snap.get("from")}–${snap.get("to")}`, requestId: ctx.requestId });
    return { leaveId: ref.id, status: input.decision };
  });
}

/* ------------------------- scheduled attendance (IST) ------------------------- */

/** Active staff who take attendance, minus anyone on approved leave that day. */
async function staffForDay(date: string) {
  const [staff, leaves] = await Promise.all([
    db().collection(COLLECTIONS.staffProfiles).where("status", "==", "active").get(),
    db().collection(COLLECTIONS.leaveRequests).where("status", "==", "approved").get(),
  ]);
  const onLeave = new Set(leaves.docs.filter((l) => onApprovedLeave(date, [l.data() as { from: string; to: string; status: string }])).map((l) => l.get("staffId") as string));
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
  const staff = await staffForDay(day.date);
  let sent = 0;
  for (const s of staff) {
    const already = await attendance().doc(`${s.uid}_${day.date}`).get();
    if (already.exists && already.get("checkInAt")) continue;
    const ref = db().collection(COLLECTIONS.notifications).doc(`att-remind-${day.date}-${s.uid}`);
    const created = await ref
      .create({
        id: ref.id,
        recipientUid: s.uid,
        recipientRole: null,
        title: "Good morning — please check in",
        body: `Hi ${s.name.split(" ")[0] || "there"}, please check in for today. If you haven't by 11:00 AM, attendance is recorded automatically at 11:00 for the admin to review.`,
        link: "/staff/attendance",
        read: false,
        createdAt: FieldValue.serverTimestamp(),
      })
      .then(() => true)
      .catch(() => false); // already sent today
    if (created) {
      sent++;
      await deliverPushForNotification(ref.id).catch(() => undefined);
    }
  }
  return { date: day.date, sent };
}

/**
 * 11:00 IST on working days: records attendance automatically for active staff who haven't
 * checked in (and aren't on approved leave) — no app needs to be open. One record per person per
 * day (deterministic id + transaction), never a second one. Marked `checkInMethod: "auto"` so the
 * admin can see and correct it; the person's own later check-in upgrades it to their real time.
 */
export async function autoCheckInAttendance(asOf: Date = new Date()): Promise<{ date: string; recorded: number; skipped?: string }> {
  const day = await workingDayInfo(asOf);
  if (!day.working) return { date: day.date, recorded: 0, skipped: day.reason ?? "not a working day" };
  const at = istInstant(day.date, "11:00");
  const staff = await staffForDay(day.date);
  const { late } = computeAttendance(parseClock("11:00"), null, parseClock(day.settings.attendance.shiftStart), day.settings.attendance.graceMinutes);
  let recorded = 0;
  for (const s of staff) {
    const ref = attendance().doc(`${s.uid}_${day.date}`);
    const did = await db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists && snap.get("checkInAt")) return false;
      tx.set(ref, {
        id: ref.id, staffId: s.uid, staffName: s.name, date: day.date,
        checkInAt: Timestamp.fromDate(at), checkOutAt: null, workedMinutes: 0, late, corrected: false,
        verification: "none", checkInPhotoUrl: null, checkOutMethod: null, checkInMethod: "auto",
        updatedAt: FieldValue.serverTimestamp(),
      });
      return true;
    });
    if (did) recorded++;
  }
  if (recorded) await writeAuditNow({ action: "attendance.auto_checkin", actor: SYSTEM_ACTOR, targetType: "attendance", targetId: null, summary: `${recorded} staff checked in automatically at 11:00 IST on ${day.date}`, requestId: "system" });
  return { date: day.date, recorded };
}

/** Admin: the person was not actually at work (e.g. an automatic 11:00 record) — remove the day's record. */
export async function markAttendanceAbsent(ctx: CommandContext, input: z.output<typeof attendanceAbsentSchema>) {
  const c = ctx.caller!;
  if (c.role !== "admin" && !(c.role === "staff" && c.permissions.includes("attendance.manage"))) throw forbidden();
  const actor = actorOf(ctx);
  const ref = attendance().doc(`${input.staffId}_${input.date}`);
  return db().runTransaction(async (tx) => {
    const before = await tx.get(ref);
    if (!before.exists) throw notFound("Attendance record");
    tx.delete(ref);
    writeAudit(tx, { action: "attendance.mark_absent", actor, targetType: "attendance", targetId: ref.id, summary: `Marked absent: ${before.get("staffName")} on ${input.date}`, before: before.data() ?? null, after: null, reason: input.reason, requestId: ctx.requestId });
    return { id: ref.id };
  });
}
