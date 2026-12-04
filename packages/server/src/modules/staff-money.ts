/**
 * Staff money entries: cash/UPI a staff member reports receiving from a customer, or handing over
 * to the shop. They are the staff member's own record until an admin verifies or rejects them.
 * A verified entry is NOT a customer payment: payments are still recorded through createPayment,
 * so nothing here can mark a repair as paid.
 */
import { canStaffActOnJob } from "@lsc/business-rules";
import { COLLECTIONS } from "@lsc/constants";
import type { ServiceJobDoc, StaffTransactionDoc } from "@lsc/shared-types";
import type { recordStaffTransactionSchema, reviewStaffTransactionSchema, z } from "@lsc/validation";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { deterministicId } from "../crypto";
import { AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { notifyInApp } from "../notifications/outbox";
import { istInstant } from "../time";

const col = () => db().collection(COLLECTIONS.staffTransactions);

export async function recordStaffTransaction(ctx: CommandContext, input: z.output<typeof recordStaffTransactionSchema>) {
  const caller = ctx.caller!;
  const actor = actorOf(ctx);
  const ref = col().doc(deterministicId("stx", caller.uid, input.clientRequestId));

  let occurredAt = Timestamp.fromDate(ctx.now);
  if (input.occurredAt) {
    const [date, time] = input.occurredAt.split("T") as [string, string];
    const when = istInstant(date, time);
    // Entries can be back-dated by up to 30 days, never future-dated.
    if (when.getTime() > ctx.now.getTime() + 5 * 60_000 || when.getTime() < ctx.now.getTime() - 30 * 86_400_000) {
      throw new AppError("VALIDATION_FAILED", "Date and time must be within the last 30 days.", { fieldErrors: { occurredAt: ["validation.invalidDate"] } });
    }
    occurredAt = Timestamp.fromDate(when);
  }

  return db().runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    if (existing.exists) return { transactionId: ref.id, status: existing.get("status") as string };

    let job: (ServiceJobDoc & { id: string }) | null = null;
    if (input.serviceId) {
      const jSnap = await tx.get(db().collection(COLLECTIONS.serviceJobs).doc(input.serviceId));
      if (!jSnap.exists) throw notFound("Repair");
      job = { ...(jSnap.data() as ServiceJobDoc), id: jSnap.id };
      // Staff can only log money against repairs they are allowed to work on.
      if (!canStaffActOnJob(caller, job.assignedTechnicianId)) throw notFound("Repair");
    }

    const doc: Omit<StaffTransactionDoc, "occurredAt" | "createdAt"> & Record<string, unknown> = {
      id: ref.id,
      staffUid: caller.uid,
      staffName: caller.displayName,
      type: input.type,
      amountPaise: input.amountPaise,
      method: input.method,
      serviceId: job?.id ?? null,
      serviceCode: job?.code ?? null,
      repairId: job?.repairId ?? null,
      note: input.note ?? null,
      status: "PENDING",
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: null,
    };
    tx.create(ref, { ...doc, occurredAt, createdAt: FieldValue.serverTimestamp() });
    notifyInApp(tx, {
      recipientRole: "admin",
      title: `${input.type === "RECEIVED_FROM_CUSTOMER" ? "Money received" : "Money handed over"} · ₹${(input.amountPaise / 100).toFixed(2)}`,
      body: `${caller.displayName}${job ? ` · ${job.repairId ?? job.code}` : ""} — needs verification`,
      link: "/admin/staff-money",
    });
    writeAudit(tx, { action: "staffMoney.record", actor, targetType: "staffTransaction", targetId: ref.id, summary: `${input.type} ₹${(input.amountPaise / 100).toFixed(2)} (${input.method})`, after: { amountPaise: input.amountPaise, serviceId: job?.id ?? null }, requestId: ctx.requestId });
    return { transactionId: ref.id, status: "PENDING" };
  });
}

/** Admin confirms or rejects an entry. Decisions are final and audited; the entry itself is never edited or deleted. */
export async function reviewStaffTransaction(ctx: CommandContext, input: z.output<typeof reviewStaffTransactionSchema>) {
  const caller = ctx.caller!;
  if (caller.role !== "admin") throw forbidden();
  const actor = actorOf(ctx);
  const ref = col().doc(input.transactionId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Entry");
    const entry = snap.data() as StaffTransactionDoc;
    if (entry.status !== "PENDING") throw new AppError("INVALID_TRANSITION", "This entry has already been reviewed.", { rule: "ALREADY_REVIEWED" });
    const status = input.decision === "verify" ? "VERIFIED" : "REJECTED";
    tx.update(ref, { status, reviewedBy: actor, reviewedAt: FieldValue.serverTimestamp(), reviewNote: input.note ?? null });
    notifyInApp(tx, { recipientUid: entry.staffUid, title: `Money entry ${status === "VERIFIED" ? "verified" : "rejected"}`, body: `₹${(entry.amountPaise / 100).toFixed(2)}${input.note ? ` · ${input.note}` : ""}`, link: "/staff/money" });
    writeAudit(tx, { action: `staffMoney.${input.decision}`, actor, targetType: "staffTransaction", targetId: entry.id, summary: `${entry.staffName} · ${entry.type} ₹${(entry.amountPaise / 100).toFixed(2)} → ${status}`, before: { status: entry.status }, after: { status }, reason: input.note ?? null, requestId: ctx.requestId });
    return { transactionId: entry.id, status };
  });
}
