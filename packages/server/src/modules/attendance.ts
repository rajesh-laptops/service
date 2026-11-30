import { computeAttendance, parseClock } from "@lsc/business-rules";
import { COLLECTIONS } from "@lsc/constants";
import { attendanceCorrectionSchema, leaveDecisionSchema, leaveRequestSchema, type z } from "@lsc/validation";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { getSettings } from "../settings";
import { businessDateKey, businessMinuteOfDay, istInstant } from "../time";

const attendance = () => db().collection(COLLECTIONS.attendance);

function staffOnly(ctx: CommandContext) {
  const c = ctx.caller!;
  if (c.role !== "staff" && c.role !== "admin") throw forbidden();
  return c;
}

/** Check-in uses the server clock (never the device clock). One record per staff per business day. */
export async function checkIn(ctx: CommandContext) {
  const c = staffOnly(ctx);
  const settings = await getSettings();
  const now = new Date();
  const date = businessDateKey(now);
  const ref = attendance().doc(`${c.uid}_${date}`);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists && snap.get("checkInAt")) throw new AppError("CONFLICT", "You have already checked in today.", { rule: "ALREADY_CHECKED_IN" });
    const { late } = computeAttendance(businessMinuteOfDay(now), null, parseClock(settings.attendance.shiftStart), settings.attendance.graceMinutes);
    tx.set(ref, { id: ref.id, staffId: c.uid, staffName: c.displayName, date, checkInAt: Timestamp.fromDate(now), checkOutAt: null, workedMinutes: 0, late, corrected: false, updatedAt: FieldValue.serverTimestamp() });
    return { date, late };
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
    if (snap.get("checkOutAt")) throw new AppError("CONFLICT", "You have already checked out today.", { rule: "ALREADY_CHECKED_OUT" });
    const inAt = (snap.get("checkInAt") as Timestamp).toDate();
    const worked = Math.max(0, Math.round((now.getTime() - inAt.getTime()) / 60000));
    tx.update(ref, { checkOutAt: Timestamp.fromDate(now), workedMinutes: worked, updatedAt: FieldValue.serverTimestamp() });
    return { date, workedMinutes: worked };
  });
}

/** Admin correction with mandatory reason; previous values are preserved in the audit log. */
export async function correctAttendance(ctx: CommandContext, input: z.output<typeof attendanceCorrectionSchema>) {
  const c = ctx.caller!;
  if (c.role !== "admin" && !(c.role === "staff" && c.permissions.includes("attendance.manage"))) throw forbidden();
  if (input.checkOut && input.checkOut <= input.checkIn) throw new AppError("VALIDATION_FAILED", "Check-out must be after check-in.");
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
