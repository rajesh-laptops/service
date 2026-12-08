import { isServiceActive } from "@lsc/business-rules";
import { COLLECTIONS } from "@lsc/constants";
import type { z } from "@lsc/validation";
import type { deleteServiceJobSchema, updateRepairIdentifiersSchema } from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { bumpSummary } from "../aggregates";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { addTimeline } from "../timeline";

/**
 * Safely change a repair's Repair ID and/or Laptop ID.
 *
 * - Uniqueness is guaranteed transactionally through server-only index collections
 *   (`repairIds`, `laptopIds`): the new ID is claimed and the old one released atomically.
 * - Every record that stores the Repair ID is updated in the same transaction (the repair, its
 *   booking, estimate-approval tokens and staff money entries), so nothing points at a stale ID.
 * - The old Repair ID is kept in `previousRepairIds`, so tracking links and messages already sent
 *   to the customer keep working.
 * - Every change is written to the audit log (who, when, before → after, reason) and to the
 *   repair's internal timeline.
 */
export async function updateRepairIdentifiers(ctx: CommandContext, input: z.output<typeof updateRepairIdentifiersSchema>) {
  const c = ctx.caller!;
  if (c.role !== "admin" && !(c.role === "staff" && (c.permissions.includes("services.update") || c.permissions.includes("services.create")))) throw forbidden();
  const actor = actorOf(ctx);
  const jobRef = db().collection(COLLECTIONS.serviceJobs).doc(input.serviceId);

  return db().runTransaction(async (tx) => {
    const snap = await tx.get(jobRef);
    if (!snap.exists) throw notFound("Repair");
    const job = snap.data() as { id: string; code: string; repairId?: string | null; laptopId?: string | null; customerId: string; dealerId: string | null; source?: { type?: string; refId?: string | null }; previousRepairIds?: string[] };
    const oldRepairId = job.repairId ?? null;
    const oldLaptopId = job.laptopId ?? null;
    const newRepairId = input.repairId && input.repairId !== oldRepairId ? input.repairId : null;
    const newLaptopId = input.laptopId !== undefined && (input.laptopId || null) !== oldLaptopId ? input.laptopId || null : undefined;
    if (!newRepairId && newLaptopId === undefined) throw new AppError("VALIDATION_FAILED", "Nothing to change: the IDs are the same as before.", { expose: true });

    // ---- reads (all before writes) ----
    const repairIndex = db().collection(COLLECTIONS.repairIds);
    const laptopIndex = db().collection("laptopIds");
    if (newRepairId) {
      const taken = await tx.get(repairIndex.doc(newRepairId));
      if (taken.exists && taken.get("targetId") !== job.id) throw new AppError("CONFLICT", `Repair ID ${newRepairId} is already used by another repair.`, { rule: "REPAIR_ID_TAKEN", expose: true });
      const clash = await tx.get(db().collection(COLLECTIONS.serviceJobs).where("repairId", "==", newRepairId).limit(1));
      if (clash.docs.some((d) => d.id !== job.id)) throw new AppError("CONFLICT", `Repair ID ${newRepairId} is already used by another repair.`, { rule: "REPAIR_ID_TAKEN", expose: true });
    }
    if (newLaptopId) {
      const taken = await tx.get(laptopIndex.doc(newLaptopId));
      if (taken.exists && taken.get("targetId") !== job.id) throw new AppError("CONFLICT", `Laptop ID ${newLaptopId} is already used by another laptop.`, { rule: "LAPTOP_ID_TAKEN", expose: true });
    }
    const bookings = newRepairId && oldRepairId ? await tx.get(db().collection(COLLECTIONS.bookings).where("repairId", "==", oldRepairId).limit(5)) : null;
    const tokens = newRepairId ? await tx.get(db().collection(COLLECTIONS.estimateApprovalTokens).where("serviceId", "==", job.id).limit(50)) : null;
    const money = newRepairId ? await tx.get(db().collection(COLLECTIONS.staffTransactions).where("serviceId", "==", job.id).limit(100)) : null;

    // ---- writes ----
    const patch: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
    const changes: string[] = [];
    if (newRepairId) {
      tx.set(repairIndex.doc(newRepairId), { repairId: newRepairId, kind: "service", targetId: job.id, createdAt: FieldValue.serverTimestamp() });
      if (oldRepairId) tx.set(repairIndex.doc(oldRepairId), { replacedBy: newRepairId, retiredAt: FieldValue.serverTimestamp() }, { merge: true });
      patch.repairId = newRepairId;
      if (oldRepairId) patch.previousRepairIds = FieldValue.arrayUnion(oldRepairId);
      bookings?.docs.forEach((d) => tx.update(d.ref, { repairId: newRepairId, updatedAt: FieldValue.serverTimestamp() }));
      tokens?.docs.forEach((d) => tx.update(d.ref, { repairId: newRepairId }));
      money?.docs.forEach((d) => tx.update(d.ref, { repairId: newRepairId }));
      changes.push(`Repair ID ${oldRepairId ?? "—"} → ${newRepairId}`);
    }
    if (newLaptopId !== undefined) {
      if (newLaptopId) tx.set(laptopIndex.doc(newLaptopId), { laptopId: newLaptopId, targetId: job.id, createdAt: FieldValue.serverTimestamp() });
      if (oldLaptopId) tx.delete(laptopIndex.doc(oldLaptopId));
      patch.laptopId = newLaptopId;
      changes.push(`Laptop ID ${oldLaptopId ?? "—"} → ${newLaptopId ?? "—"}`);
    }
    tx.update(jobRef, patch);
    const summary = `${changes.join("; ")} by ${actor.name}`;
    addTimeline(tx, job, { type: "note", message: `${summary}. Reason: ${input.reason}`, visibility: "internal", actor });
    writeAudit(tx, {
      action: "service.identifiers.update",
      actor,
      targetType: "service",
      targetId: job.id,
      summary: `${job.code}: ${changes.join("; ")}`,
      before: { repairId: oldRepairId, laptopId: oldLaptopId },
      after: { repairId: newRepairId ?? oldRepairId, laptopId: newLaptopId === undefined ? oldLaptopId : newLaptopId },
      reason: input.reason,
      requestId: ctx.requestId,
    });
    return { serviceId: job.id, repairId: newRepairId ?? oldRepairId, laptopId: newLaptopId === undefined ? oldLaptopId : newLaptopId, updatedReferences: (bookings?.size ?? 0) + (tokens?.size ?? 0) + (money?.size ?? 0) };
  });
}

/**
 * Admin: remove a repair/laptop record that was added by mistake. Soft delete — the record, its
 * Repair ID (never reused), photos and history stay for the audit trail, but it disappears from
 * every list, dashboard queue and customer tracking. Blocked once any money was recorded or an
 * invoice exists, so finance records always stay consistent (cancel/close the repair instead).
 */
export async function deleteServiceJob(ctx: CommandContext, input: z.output<typeof deleteServiceJobSchema>) {
  const c = ctx.caller!;
  if (c.role !== "admin") throw forbidden("Only an admin can delete a repair record.");
  const actor = actorOf(ctx);
  const ref = db().collection(COLLECTIONS.serviceJobs).doc(input.serviceId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("deleted")) throw notFound("Repair");
    const paid = Number(snap.get("finance.netPaidPaise") ?? 0);
    const charges = Number(snap.get("finance.chargesTotalPaise") ?? 0);
    if (paid !== 0 || snap.get("finance.invoiceId")) {
      throw new AppError("BUSINESS_RULE", "This repair has payments or an invoice, so it can't be deleted. Cancel or close it instead.", { rule: "HAS_FINANCE", expose: true });
    }
    const techId = snap.get("assignedTechnicianId") as string | null;
    tx.update(ref, { deleted: true, deletedAt: FieldValue.serverTimestamp(), deletedBy: actor, deleteReason: input.reason, updatedAt: FieldValue.serverTimestamp() });
    bumpSummary(tx, { servicesByStatus: { [snap.get("status") as string]: FieldValue.increment(-1) }, totals: { services: FieldValue.increment(-1) } });
    if (techId && isServiceActive(snap.get("status"))) tx.set(db().collection(COLLECTIONS.staffProfiles).doc(techId), { activeJobs: FieldValue.increment(-1) }, { merge: true });
    const job = { id: ref.id, code: snap.get("code") as string, customerId: snap.get("customerId") as string, dealerId: (snap.get("dealerId") as string | null) ?? null };
    addTimeline(tx, job, { type: "note", message: `Repair record deleted by ${actor.name}. Reason: ${input.reason}`, visibility: "internal", actor });
    writeAudit(tx, { action: "service.delete", actor, targetType: "service", targetId: ref.id, summary: `Deleted repair ${job.code} (${snap.get("repairId") ?? "no Repair ID"})`, before: { status: snap.get("status"), repairId: snap.get("repairId") ?? null, chargesPaise: charges }, after: { deleted: true }, reason: input.reason, requestId: ctx.requestId });
    return { serviceId: ref.id, deleted: true };
  });
}
