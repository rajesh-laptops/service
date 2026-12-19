import type { OrderBalance, WaTemplateKey } from "@lsc/business-rules";
import { COLLECTIONS, type Permission } from "@lsc/constants";
import type { z } from "@lsc/validation";
import type { logWhatsAppOpenedSchema, orderBalanceSchema, saveWhatsAppTemplatesSchema, setRepairStageSchema, updateRepairDetailsSchema } from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { AppError, forbidden } from "../errors";
import { db } from "../firebase";
import { settingsRef } from "../settings";
import { addTimeline } from "../timeline";
import { loadJob, moveJobToStage } from "./services";

function requirePermission(ctx: CommandContext, permission: Permission) {
  const c = ctx.caller!;
  if (c.role === "admin") return;
  if (c.role !== "staff" || !c.permissions.includes(permission)) throw forbidden();
}

const TEMPLATE_LABEL: Record<WaTemplateKey, string> = {
  received: "Laptop received",
  order_balance: "Order received – payment balance",
  estimate: "Estimate approval",
  ready: "Ready to collect",
  payment: "Payment confirmation",
  delivered: "Delivered successfully",
  thank_you: "Thank you",
};

/** One-tap status update from the repairs dashboard. */
export async function setRepairStage(ctx: CommandContext, input: z.output<typeof setRepairStageSchema>) {
  requirePermission(ctx, "services.update");
  return db().runTransaction(async (tx) => {
    const { ref, job } = await loadJob(tx, ctx, input.serviceId);
    if (job.deleted) throw new AppError("NOT_FOUND", "This repair was deleted.", { expose: true });
    const before = job.status;
    const next = moveJobToStage(tx, ref, job, input.stage, ctx, input.note ?? null);
    if (next.status !== before) {
      writeAudit(tx, { action: "service.stage", actor: actorOf(ctx), targetType: "serviceJob", targetId: job.id, summary: `${job.repairId ?? job.code}: ${before} → ${next.status} (stage ${input.stage})`, requestId: ctx.requestId });
    }
    return { serviceId: job.id, status: next.status, changed: next.status !== before };
  });
}

/** Correct the main details of a repair record. Every change is kept in the history and audit log. */
export async function updateRepairDetails(ctx: CommandContext, input: z.output<typeof updateRepairDetailsSchema>) {
  requirePermission(ctx, "services.update");
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref, job } = await loadJob(tx, ctx, input.serviceId);
    if (job.deleted) throw new AppError("NOT_FOUND", "This repair was deleted.", { expose: true });
    const before = {
      customerName: job.customerName,
      customerPhone: job.customerPhone,
      brand: job.laptop.brand,
      model: job.laptop.model,
      problemDescription: job.problemDescription,
      problems: (job.problems ?? []).join(","),
      estimatedAmountPaise: job.estimatedAmountPaise ?? null,
    };
    const after = {
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      brand: input.brand,
      model: input.model,
      problemDescription: input.problemDescription,
      problems: (input.problems ?? job.problems ?? []).join(","),
      estimatedAmountPaise: input.estimatedAmountPaise ?? null,
    };
    const changed = (Object.keys(after) as (keyof typeof after)[]).filter((k) => before[k] !== after[k]);
    if (!changed.length) throw new AppError("VALIDATION_FAILED", "Nothing to update.", { expose: true });
    tx.update(ref, {
      customerName: after.customerName,
      customerPhone: after.customerPhone,
      "laptop.brand": after.brand,
      "laptop.model": after.model,
      problemDescription: after.problemDescription,
      problems: after.problems ? after.problems.split(",") : [],
      estimatedAmountPaise: after.estimatedAmountPaise,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    });
    addTimeline(tx, job, { type: "note", message: `Details updated by ${actor.name}: ${changed.join(", ")}`, visibility: "internal", actor });
    writeAudit(tx, {
      action: "service.details",
      actor,
      targetType: "serviceJob",
      targetId: job.id,
      summary: `${job.repairId ?? job.code}: updated ${changed.join(", ")}`,
      before: Object.fromEntries(changed.map((k) => [k, before[k]])),
      after: Object.fromEntries(changed.map((k) => [k, after[k]])),
      requestId: ctx.requestId,
    });
    return { serviceId: job.id, changed };
  });
}

/** Owner edits the four WhatsApp Click-to-Chat templates (stored in business settings, live for everyone). */
export async function saveWhatsAppTemplates(ctx: CommandContext, input: z.output<typeof saveWhatsAppTemplatesSchema>) {
  requirePermission(ctx, "whatsapp.manage");
  const actor = actorOf(ctx);
  const templates = Object.fromEntries(Object.entries(input).filter(([, v]) => typeof v === "string" && v.trim()));
  if (!Object.keys(templates).length) throw new AppError("VALIDATION_FAILED", "Nothing to save.", { expose: true });
  return db().runTransaction(async (tx) => {
    tx.set(settingsRef(), { whatsappTemplates: templates, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid }, { merge: true });
    writeAudit(tx, { action: "settings.whatsapp_templates", actor, targetType: "settings", targetId: "main", summary: `Updated WhatsApp templates: ${Object.keys(templates).join(", ")}`, after: templates, requestId: ctx.requestId });
    return { saved: true };
  });
}

/**
 * Activity history entry when the owner opens WhatsApp with a prefilled message. This is NOT a
 * delivery receipt: WhatsApp only opens, and the owner decides whether to press Send.
 */
export async function logWhatsAppOpened(ctx: CommandContext, input: z.output<typeof logWhatsAppOpenedSchema>) {
  requirePermission(ctx, "services.view");
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    // Any team member who can see the repair may open WhatsApp for it (not only the assigned technician).
    const { job } = await loadJob(tx, ctx, input.serviceId, { requireAssignment: false });
    // Same message opened again within a minute (double tap, phone + desktop) → not logged twice.
    const last = job as { lastWhatsAppOpenedAtMs?: number; lastWhatsAppTemplate?: string };
    if (last.lastWhatsAppTemplate === input.template && Date.now() - (last.lastWhatsAppOpenedAtMs ?? 0) < 60_000) return { logged: false, duplicate: true };
    addTimeline(tx, job, { type: "note", message: `WhatsApp opened by ${actor.name} with the "${TEMPLATE_LABEL[input.template]}" message (sending is not confirmed)`, visibility: "internal", actor });
    tx.update(db().collection(COLLECTIONS.serviceJobs).doc(job.id), { lastWhatsAppOpenedAt: FieldValue.serverTimestamp(), lastWhatsAppOpenedAtMs: Date.now(), lastWhatsAppTemplate: input.template });
    return { logged: true };
  });
}

/**
 * Fresh amounts for the "Order Received – Payment Balance" WhatsApp message, read at the moment the
 * message is prepared (never from a cached screen):
 *  1. invoices linked to the repair (not cancelled): their totals and the payments recorded on them;
 *  2. otherwise the repair's own charges and payment ledger (payments − refunds/reversals);
 *  3. otherwise the estimate, with nothing received.
 */
export async function getOrderBalance(ctx: CommandContext, input: z.output<typeof orderBalanceSchema>): Promise<OrderBalance> {
  requirePermission(ctx, "services.view");
  const jobSnap = await db().collection(COLLECTIONS.serviceJobs).doc(input.serviceId).get();
  if (!jobSnap.exists || jobSnap.get("deleted")) throw new AppError("NOT_FOUND", "Repair not found.");
  if (jobSnap.get("dealerId")) throw new AppError("BUSINESS_RULE", "Dealer repairs are billed to the dealer account.", { expose: true });
  const eta = jobSnap.get("estimatedDeliveryAt") as { toDate?: () => Date } | null | undefined;
  // A malformed delivery date must never stop the amounts from loading.
  let expectedDelivery: string | null = null;
  try {
    const d = eta?.toDate?.();
    expectedDelivery = d && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : null;
  } catch {
    expectedDelivery = null;
  }
  const base = { expectedDelivery, checkedAtMs: Date.now() };
  const invs = await db().collection("productInvoices").where("serviceId", "==", input.serviceId).limit(20).get();
  const live = invs.docs.filter((d) => d.get("status") !== "cancelled");
  if (live.length) {
    const totalPaise = live.reduce((s, d) => s + ((d.get("totalPaise") as number) ?? 0), 0);
    const receivedPaise = live.reduce((s, d) => s + ((d.get("paidPaise") as number) ?? 0), 0);
    return { source: "invoice", totalPaise, receivedPaise, balancePaise: Math.max(0, totalPaise - receivedPaise), ...base };
  }
  const charges = (jobSnap.get("finance.chargesTotalPaise") as number | undefined) ?? 0;
  const paid = (jobSnap.get("finance.netPaidPaise") as number | undefined) ?? 0;
  if (charges > 0 || paid > 0) return { source: "repair", totalPaise: charges, receivedPaise: paid, balancePaise: Math.max(0, charges - paid), ...base };
  const estimate = (jobSnap.get("estimatedAmountPaise") as number | null | undefined) ?? 0;
  if (estimate > 0) return { source: "estimate", totalPaise: estimate, receivedPaise: 0, balancePaise: estimate, ...base };
  return { source: "none", totalPaise: 0, receivedPaise: 0, balancePaise: 0, ...base };
}
