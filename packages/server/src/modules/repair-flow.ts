import type { WaTemplateKey } from "@lsc/business-rules";
import { COLLECTIONS, type Permission } from "@lsc/constants";
import type { z } from "@lsc/validation";
import type { logWhatsAppOpenedSchema, saveWhatsAppTemplatesSchema, setRepairStageSchema, updateRepairDetailsSchema } from "@lsc/validation";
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
  diagnosis: "Diagnosis completed",
  estimate: "Estimate approval",
  repairing: "Repair in progress",
  repaired: "Repaired successfully",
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
    const { job } = await loadJob(tx, ctx, input.serviceId);
    addTimeline(tx, job, { type: "note", message: `WhatsApp opened by ${actor.name} with the "${TEMPLATE_LABEL[input.template]}" message`, visibility: "internal", actor });
    tx.update(db().collection(COLLECTIONS.serviceJobs).doc(job.id), { lastWhatsAppOpenedAt: FieldValue.serverTimestamp(), lastWhatsAppTemplate: input.template });
    return { logged: true };
  });
}
