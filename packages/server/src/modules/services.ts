import { calculateEstimate, canStaffActOnJob, canTransitionService, isServiceActive, type ServiceGuardContext } from "@lsc/business-rules";
import { APP_NAME, COLLECTIONS, type NotificationEvent, type Permission, type ServiceStatus, type TimelineVisibility } from "@lsc/constants";
import type { Actor, BookingDoc, DealerSubmissionDoc, EstimateDoc, ServiceJobDoc } from "@lsc/shared-types";
import {
  assignTechnicianSchema,
  completeIntakeSchema,
  createWalkInServiceSchema,
  deliverySchema,
  diagnosisSchema,
  estimateDecisionSchema,
  internalNoteSchema,
  isSafeMediaReference,
  partsReceivedSchema,
  publishEstimateSchema,
  qualityTestingSchema,
  repairUpdateSchema,
  requestPartsSchema,
  serviceIdSchema,
  timelineNoteSchema,
  updateServiceStatusSchema,
  type IntakeChecklistInput,
  type z,
} from "@lsc/validation";
import { FieldValue, Timestamp, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { bumpDaily, bumpSummary, inc, serviceStatusDelta } from "../aggregates";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { deterministicId, generateRepairId, randomToken, sha256 } from "../crypto";
import { assertRule, AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { reserveNumber } from "../ids";
import { enqueueNotification, notifyInApp } from "../notifications/outbox";
import { getSettings } from "../settings";
import { addTimeline, serviceRef } from "../timeline";
import { postDealerTxnInTx, readDealerForLedger } from "./dealers";
import { resolveCustomer, upsertCustomer } from "./customers";

/* ================================ helpers ================================== */

/** Customer notification triggered when a job enters a status. */
export const STATUS_EVENTS: Partial<Record<ServiceStatus, NotificationEvent>> = {
  LAPTOP_RECEIVED: "laptop_received",
  DIAGNOSIS_COMPLETED: "diagnosis_completed",
  APPROVED: "estimate_approved",
  REJECTED: "estimate_rejected",
  REPAIR_IN_PROGRESS: "repair_started",
  PARTS_REQUIRED: "parts_required",
  REPAIR_COMPLETED: "repair_completed",
  QUALITY_TESTING: "testing_started",
  TESTING_PASSED: "testing_passed",
  READY_FOR_COLLECTION: "ready_for_collection",
  DELIVERED: "laptop_delivered",
  WARRANTY_ACTIVE: "warranty_information",
};

export interface LoadedJob {
  ref: DocumentReference;
  job: ServiceJobDoc;
}

/** READ: load a job and enforce role + assignment scope for staff. */
export async function loadJob(tx: Transaction, ctx: CommandContext, serviceId: string, opts: { requireAssignment?: boolean } = { requireAssignment: true }): Promise<LoadedJob> {
  const ref = serviceRef(serviceId);
  const snap = await tx.get(ref);
  if (!snap.exists) throw notFound("Service job");
  const job = { ...(snap.data() as ServiceJobDoc), id: snap.id };
  const caller = ctx.caller!;
  if (caller.role === "staff" && opts.requireAssignment !== false && !canStaffActOnJob(caller, job.assignedTechnicianId)) {
    throw forbidden("This job is not assigned to you.");
  }
  if (caller.role === "customer" || caller.role === "dealer") throw notFound("Service job");
  return { ref, job };
}

function guardContext(job: ServiceJobDoc, patch: Partial<ServiceGuardContext> = {}): ServiceGuardContext {
  return {
    holdFromStatus: job.holdFromStatus,
    hasApprovedEstimate: !!job.approvedEstimateId,
    testingPassed: job.testingPassed,
    repairDeclined: job.repairDeclined,
    chargesTotalPaise: job.finance.chargesTotalPaise,
    netPaidPaise: job.finance.netPaidPaise,
    intakeCompleted: job.intakeCompleted,
    ...patch,
  };
}

export function notificationVars(job: ServiceJobDoc, extra: Record<string, string> = {}, businessName = APP_NAME): Record<string, string> {
  return {
    customer_name: job.customerName,
    service_code: job.code,
    repair_id: job.repairId ?? job.code,
    laptop: `${job.laptop.brand} ${job.laptop.model}`,
    business_name: businessName,
    ...extra,
  };
}

/**
 * WRITE: apply one status change — guard check, job update, permanent timeline event,
 * aggregate counters, dealer-submission mirror, workload counter and customer notification.
 * Returns the mutated job so callers can chain transitions in one transaction.
 */
export function applyTransition(
  tx: Transaction,
  ref: DocumentReference,
  job: ServiceJobDoc,
  to: ServiceStatus,
  o: { actor: Actor; message?: string; visibility?: TimelineVisibility; overrideReason?: string | null; patch?: Record<string, unknown>; guard?: Partial<ServiceGuardContext>; notify?: boolean; businessName?: string; vars?: Record<string, string>; requestId?: string },
): ServiceJobDoc {
  const from = job.status;
  assertRule(canTransitionService(from, to, guardContext(job, o.guard), !!o.overrideReason));
  const patch: Record<string, unknown> = { status: to, lastStatusAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), updatedBy: o.actor.uid, ...o.patch };
  if (to === "ON_HOLD") patch.holdFromStatus = from;
  if (from === "ON_HOLD") patch.holdFromStatus = null;
  tx.update(ref, patch);
  const message = o.message ?? (o.overrideReason ? `Status changed (override: ${o.overrideReason})` : "Status updated");
  const eventId = addTimeline(tx, job, { type: "status", fromStatus: from, toStatus: to, message, visibility: o.visibility ?? "customer", actor: o.actor });
  bumpSummary(tx, serviceStatusDelta(from, to));
  if (job.assignedTechnicianId) {
    const delta = (isServiceActive(to) ? 1 : 0) - (isServiceActive(from) ? 1 : 0);
    if (delta !== 0) tx.set(db().collection(COLLECTIONS.staffProfiles).doc(job.assignedTechnicianId), { activeJobs: inc(delta) }, { merge: true });
  }
  if (job.source.type === "dealer" && job.source.refId) {
    tx.update(db().collection(COLLECTIONS.dealerSubmissions).doc(job.source.refId), { serviceStatus: to, updatedAt: FieldValue.serverTimestamp() });
  }
  if (o.overrideReason) {
    writeAudit(tx, { action: "service.override", actor: o.actor, targetType: "serviceJob", targetId: job.id, summary: `${job.code}: ${from} → ${to} (override)`, reason: o.overrideReason, requestId: o.requestId });
  }
  const event = STATUS_EVENTS[to];
  if (o.notify !== false && event && o.visibility !== "internal") {
    enqueueNotification(tx, {
      dedupeKey: `${event}:${job.id}:${eventId}`,
      event,
      recipientPhone: job.customerPhone,
      customerId: job.customerId,
      serviceId: job.id,
      locale: job.preferredLocale ?? "en",
      variables: notificationVars(job, o.vars, o.businessName),
    });
  }
  return { ...job, ...(patch as Partial<ServiceJobDoc>), status: to, holdFromStatus: to === "ON_HOLD" ? from : from === "ON_HOLD" ? null : job.holdFromStatus };
}

function requirePermission(ctx: CommandContext, permission: Permission) {
  const c = ctx.caller!;
  if (c.role === "admin") return;
  if (c.role !== "staff" || !c.permissions.includes(permission)) throw forbidden();
}

/* ============================== service creation =========================== */

type SourceSpec = { kind: "booking"; bookingId: string; assignedTechnicianId?: string } | { kind: "dealer"; submissionId: string; assignedTechnicianId?: string };

interface NewJobData {
  repairId: string;
  source: ServiceJobDoc["source"];
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  preferredLocale: "en" | "te" | "hi";
  dealerId: string | null;
  dealerName: string | null;
  laptop: ServiceJobDoc["laptop"];
  problemCategory: ServiceJobDoc["problemCategory"];
  problemDescription: string;
  dealerPricePaise?: number | null;
}

function writeNewJob(tx: Transaction, ref: DocumentReference, code: string, d: NewJobData, actor: Actor): ServiceJobDoc {
  const doc = {
    id: ref.id,
    code,
    ...d,
    dealerPricePaise: d.dealerPricePaise ?? null,
    status: "SERVICE_CREATED" as ServiceStatus,
    holdFromStatus: null,
    assignedTechnicianId: null,
    assignedTechnicianName: null,
    intakeCompleted: false,
    receivedAt: null,
    currentEstimateId: null,
    approvedEstimateId: null,
    approvedEstimateVersion: null,
    repairDeclined: false,
    testingPassed: false,
    finance: { chargesTotalPaise: 0, netPaidPaise: 0, invoiceId: null, invoiceCode: null },
    warranty: null,
    deliveredAt: null,
    readyAt: null,
    lastStatusAt: FieldValue.serverTimestamp(),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    createdBy: actor.uid,
  };
  tx.create(ref, doc);
  addTimeline(tx, { id: ref.id, customerId: d.customerId, dealerId: d.dealerId }, { type: "status", fromStatus: null, toStatus: "SERVICE_CREATED", message: `Service ${code} created`, visibility: "customer", actor });
  bumpSummary(tx, { ...serviceStatusDelta(null, "SERVICE_CREATED"), totals: { services: inc(1) } });
  bumpDaily(tx, { servicesCreated: 1 });
  return doc as unknown as ServiceJobDoc;
}

async function readTechnician(tx: Transaction, uid: string | undefined) {
  if (!uid) return null;
  const snap = await tx.get(db().collection(COLLECTIONS.users).doc(uid));
  if (!snap.exists || !["staff", "admin"].includes(snap.get("role") as string) || snap.get("status") !== "active") {
    throw new AppError("BUSINESS_RULE", "Select an active technician.", { rule: "INVALID_TECHNICIAN" });
  }
  return { uid, name: snap.get("displayName") as string };
}

function assignInTx(tx: Transaction, ref: DocumentReference, job: ServiceJobDoc, tech: { uid: string; name: string }, actor: Actor): ServiceJobDoc {
  if (job.assignedTechnicianId && isServiceActive(job.status)) {
    tx.set(db().collection(COLLECTIONS.staffProfiles).doc(job.assignedTechnicianId), { activeJobs: inc(-1) }, { merge: true });
  }
  if (isServiceActive(job.status)) tx.set(db().collection(COLLECTIONS.staffProfiles).doc(tech.uid), { activeJobs: inc(1) }, { merge: true });
  tx.update(ref, { assignedTechnicianId: tech.uid, assignedTechnicianName: tech.name, updatedAt: FieldValue.serverTimestamp() });
  addTimeline(tx, job, { type: "assignment", message: `Assigned to ${tech.name}`, visibility: "internal", actor });
  notifyInApp(tx, { recipientUid: tech.uid, title: `New job ${job.code}`, body: `${job.laptop.brand} ${job.laptop.model} — ${job.problemDescription.slice(0, 80)}`, link: `/staff/job-details/${job.id}` });
  return { ...job, assignedTechnicianId: tech.uid, assignedTechnicianName: tech.name };
}

/** The single service-creation path for converted bookings and dealer submissions. */
export async function createServiceFromSource(ctx: CommandContext, spec: SourceSpec) {
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const settings = await getSettings(tx);
    const tech = await readTechnician(tx, spec.assignedTechnicianId);
    let data: NewJobData;
    let sourceRef: DocumentReference;
    let customerRes: Awaited<ReturnType<typeof resolveCustomer>> | null = null;
    let prevBookingStatus: string | null = null;
    let dealerSub: DealerSubmissionDoc | null = null;

    if (spec.kind === "booking") {
      sourceRef = db().collection(COLLECTIONS.bookings).doc(spec.bookingId);
      const snap = await tx.get(sourceRef);
      if (!snap.exists) throw notFound("Booking");
      const b = snap.data() as BookingDoc;
      if (b.serviceId) return { serviceId: b.serviceId, code: b.serviceCode, duplicate: true };
      if (!["NEW", "CONFIRMED", "RESCHEDULED"].includes(b.status)) throw new AppError("INVALID_TRANSITION", `A ${b.status} booking cannot be converted.`, { rule: "INVALID_TRANSITION" });
      prevBookingStatus = b.status;
      data = {
        repairId: b.repairId || generateRepairId(),
        source: { type: "booking", refId: b.id, refCode: b.code },
        customerId: b.customerId,
        customerName: b.customerName,
        customerPhone: b.customerPhone,
        customerEmail: b.customerEmail ? b.customerEmail.toLowerCase() : null,
        preferredLocale: b.preferredLocale,
        dealerId: null,
        dealerName: null,
        laptop: b.laptop,
        problemCategory: b.problemCategory,
        problemDescription: b.description,
      };
    } else {
      sourceRef = db().collection(COLLECTIONS.dealerSubmissions).doc(spec.submissionId);
      const snap = await tx.get(sourceRef);
      if (!snap.exists) throw notFound("Submission");
      dealerSub = snap.data() as DealerSubmissionDoc;
      if (dealerSub.serviceId) return { serviceId: dealerSub.serviceId, code: dealerSub.serviceCode, duplicate: true };
      if (dealerSub.status !== "ACCEPTED") throw new AppError("INVALID_TRANSITION", "Only accepted submissions can be converted.", { rule: "INVALID_TRANSITION" });
      customerRes = await resolveCustomer(tx, dealerSub.endCustomerPhone);
      data = {
        repairId: generateRepairId(),
        source: { type: "dealer", refId: dealerSub.id, refCode: dealerSub.code },
        customerId: "",
        customerName: dealerSub.endCustomerName,
        customerPhone: dealerSub.endCustomerPhone,
        customerEmail: null,
        preferredLocale: dealerSub.preferredLocale,
        dealerId: dealerSub.dealerId,
        dealerName: dealerSub.dealerName,
        laptop: dealerSub.laptop,
        problemCategory: dealerSub.problemCategory,
        problemDescription: dealerSub.description,
        dealerPricePaise: dealerSub.dealerPricePaise,
      };
    }
    const number = await reserveNumber(tx, "service", settings.numbering.service);

    // ---- writes ----
    number.commit();
    if (customerRes) {
      // End customers of dealers never receive WhatsApp from us unless they opt in themselves.
      const c = upsertCustomer(tx, customerRes, { name: data.customerName, phone: data.customerPhone, locale: data.preferredLocale, consent: false, consentSource: "dealer_submission" }, { services: 1 });
      data.customerId = c.id;
    } else {
      tx.update(db().collection(COLLECTIONS.customerProfiles).doc(data.customerId), { "stats.services": inc(1), updatedAt: FieldValue.serverTimestamp() });
    }
    const ref = db().collection(COLLECTIONS.serviceJobs).doc();
    let job = writeNewJob(tx, ref, number.code, data, actor);
    if (spec.kind === "booking") {
      tx.update(sourceRef, { status: "CONVERTED_TO_SERVICE", serviceId: ref.id, serviceCode: number.code, updatedAt: FieldValue.serverTimestamp() });
      tx.create(sourceRef.collection("events").doc(), { fromStatus: prevBookingStatus, toStatus: "CONVERTED_TO_SERVICE", message: `Converted to service ${number.code}`, internal: false, actor, at: FieldValue.serverTimestamp() });
      bumpSummary(tx, { bookingsByStatus: { CONVERTED_TO_SERVICE: inc(1), [prevBookingStatus!]: inc(-1) } });
    } else {
      tx.update(sourceRef, { status: "CONVERTED_TO_SERVICE", serviceId: ref.id, serviceCode: number.code, serviceStatus: "SERVICE_CREATED", updatedAt: FieldValue.serverTimestamp() });
    }
    if (tech) job = assignInTx(tx, ref, job, tech, actor);
    enqueueNotification(tx, {
      dedupeKey: `service_id_generated:${ref.id}`,
      event: "service_id_generated",
      recipientPhone: data.customerPhone,
      customerId: data.customerId,
      serviceId: ref.id,
      locale: data.preferredLocale,
      variables: notificationVars(job, {}, settings.profile?.businessName ?? APP_NAME),
    });
    writeAudit(tx, { action: "service.create", actor, targetType: "serviceJob", targetId: ref.id, summary: `${number.code} (${data.repairId}) created from ${spec.kind}`, requestId: ctx.requestId });
    return { serviceId: ref.id, code: number.code, repairId: data.repairId, duplicate: false };
  });
}

function intakeDoc(job: { id: string; customerId: string }, intake: z.output<typeof completeIntakeSchema>["intake"], actor: Actor) {
  return {
    serviceId: job.id,
    customerId: job.customerId,
    ...intake,
    visibleDamage: intake.visibleDamage ?? null,
    otherAccessories: intake.otherAccessories ?? null,
    receivedBy: intake.receivedBy ?? actor.name,
    receivedByUid: actor.uid,
    receivedAt: FieldValue.serverTimestamp(),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
}

function isAllowedAttachment(value: string, legacyPrefix: string): boolean {
  return value.startsWith(legacyPrefix) || (/^https:\/\//i.test(value) && isSafeMediaReference(value));
}

function validateIntakePhotos(paths: string[], customerId: string, serviceId: string) {
  const prefix = `customers/${customerId}/services/${serviceId}/intake/`;
  if (paths.some((p) => !isAllowedAttachment(p, prefix))) throw new AppError("VALIDATION_FAILED", "Intake photos must be uploaded to the service intake folder.");
}

/** Walk-in: create customer (if new) + service + completed intake through the same creation logic. */
export async function createWalkInService(ctx: CommandContext, input: z.output<typeof createWalkInServiceSchema>) {
  requirePermission(ctx, "services.create");
  const actor = actorOf(ctx);
  const ref = db().collection(COLLECTIONS.serviceJobs).doc(deterministicId("walkin", ctx.caller!.uid, input.clientRequestId));
  return db().runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    if (existing.exists) return { serviceId: ref.id, code: existing.get("code") as string, duplicate: true };
    const settings = await getSettings(tx);
    const tech = await readTechnician(tx, input.assignedTechnicianId);
    const customerRes = await resolveCustomer(tx, input.customer.phone);
    const number = await reserveNumber(tx, "service", settings.numbering.service);
    // Photos are uploaded before the job id exists, so walk-ins use a pending folder keyed by request id or an external HTTPS URL.
    const pendingPrefix = `customers/pending/${input.clientRequestId}/intake/`;
    if (input.intake.photos.some((p) => !isAllowedAttachment(p, pendingPrefix))) throw new AppError("VALIDATION_FAILED", "Invalid photo path.");

    number.commit();
    const c = upsertCustomer(tx, customerRes, { name: input.customer.name, phone: input.customer.phone, email: input.customer.email ?? null, locale: input.customer.preferredLocale, consent: input.customer.whatsappConsent, consentSource: "walk_in" }, { services: 1 });
    const walkInRepairId = generateRepairId();
    let job = writeNewJob(tx, ref, number.code, {
      repairId: walkInRepairId,
      source: { type: "walk_in", refId: null, refCode: null },
      customerId: c.id,
      customerName: c.name,
      customerPhone: input.customer.phone,
      customerEmail: input.customer.email ? input.customer.email.toLowerCase() : null,
      preferredLocale: input.customer.preferredLocale,
      dealerId: null,
      dealerName: null,
      laptop: { brand: input.laptop.brand, model: input.laptop.model, serialNumber: input.laptop.serialNumber ?? null },
      problemCategory: input.problemCategory,
      problemDescription: input.problemDescription,
    }, actor);
    tx.create(db().collection(COLLECTIONS.serviceIntake).doc(ref.id), intakeDoc(job, input.intake, actor));
    job = applyTransition(tx, ref, job, "LAPTOP_RECEIVED", { actor, message: "Laptop received at the counter", patch: { receivedAt: FieldValue.serverTimestamp() }, notify: false });
    job = applyTransition(tx, ref, job, "INTAKE_COMPLETED", { actor, message: "Intake checklist completed", patch: { intakeCompleted: true }, guard: { intakeCompleted: true } });
    job.intakeCompleted = true;
    if (tech) {
      job = assignInTx(tx, ref, job, tech, actor);
      job = applyTransition(tx, ref, job, "ASSIGNED_TO_TECHNICIAN", { actor, message: `Assigned to technician`, notify: false });
    }
    enqueueNotification(tx, {
      dedupeKey: `service_id_generated:${ref.id}`,
      event: "service_id_generated",
      recipientPhone: input.customer.phone,
      customerId: c.id,
      serviceId: ref.id,
      locale: input.customer.preferredLocale,
      variables: notificationVars(job, {}, settings.profile?.businessName ?? APP_NAME),
    });
    writeAudit(tx, { action: "service.walk_in", actor, targetType: "serviceJob", targetId: ref.id, summary: `${number.code} walk-in registered`, requestId: ctx.requestId });
    return { serviceId: ref.id, code: number.code, duplicate: false };
  });
}

/** Physical intake for a job created from a booking or dealer submission. */
export async function completeServiceIntake(ctx: CommandContext, input: z.output<typeof completeIntakeSchema>) {
  requirePermission(ctx, "services.update");
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref, job: loaded } = await loadJob(tx, ctx, input.serviceId, { requireAssignment: false });
    let job = loaded;
    validateIntakePhotos(input.intake.photos, job.customerId, job.id);
    if (job.intakeCompleted) throw new AppError("CONFLICT", "Intake is already completed.", { rule: "INTAKE_DONE" });
    tx.set(db().collection(COLLECTIONS.serviceIntake).doc(job.id), intakeDoc(job, input.intake, actor));
    if (input.serialNumber) tx.update(ref, { "laptop.serialNumber": input.serialNumber });
    if (job.status === "SERVICE_CREATED") job = applyTransition(tx, ref, job, "LAPTOP_RECEIVED", { actor, message: "Laptop received", patch: { receivedAt: FieldValue.serverTimestamp() }, requestId: ctx.requestId });
    job = applyTransition(tx, ref, job, "INTAKE_COMPLETED", { actor, message: "Intake checklist completed", patch: { intakeCompleted: true }, guard: { intakeCompleted: true } });
    writeAudit(tx, { action: "service.intake", actor, targetType: "serviceJob", targetId: job.id, summary: `${job.code} intake completed`, requestId: ctx.requestId });
    return { serviceId: job.id, status: job.status };
  });
}

export async function assignTechnician(ctx: CommandContext, input: z.output<typeof assignTechnicianSchema>) {
  requirePermission(ctx, "services.assign");
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref, job: loaded } = await loadJob(tx, ctx, input.serviceId, { requireAssignment: false });
    const tech = (await readTechnician(tx, input.technicianId))!;
    let job = assignInTx(tx, ref, loaded, tech, actor);
    if (job.status === "INTAKE_COMPLETED" || job.status === "REOPENED") {
      job = applyTransition(tx, ref, job, "ASSIGNED_TO_TECHNICIAN", { actor, message: input.note ?? "Technician assigned", notify: false });
    }
    writeAudit(tx, { action: "service.assign", actor, targetType: "serviceJob", targetId: job.id, summary: `${job.code} → ${tech.name}`, requestId: ctx.requestId });
    return { serviceId: job.id, technicianId: tech.uid };
  });
}

/** Generic, guarded status change. Admin may override business guards with an audited reason. */
export async function updateServiceStatus(ctx: CommandContext, input: z.output<typeof updateServiceStatusSchema>) {
  requirePermission(ctx, "services.update");
  if (input.overrideReason && ctx.caller!.role !== "admin") throw forbidden("Only an admin can override business rules.");
  if (["APPROVED", "REJECTED", "PAID", "PARTIALLY_PAID", "DELIVERED", "TESTING_PASSED", "TESTING_FAILED", "AWAITING_CUSTOMER_APPROVAL"].includes(input.to) && !input.overrideReason) {
    throw new AppError("BUSINESS_RULE", "This status is set by its dedicated workflow (approval, payment, testing or delivery).", { rule: "USE_WORKFLOW" });
  }
  const actor = actorOf(ctx);
  const settings = await getSettings();
  return db().runTransaction(async (tx) => {
    const { ref, job } = await loadJob(tx, ctx, input.serviceId);
    const next = applyTransition(tx, ref, job, input.to, { actor, message: input.note ?? undefined, visibility: input.visibility, overrideReason: input.overrideReason, businessName: settings.profile?.businessName, requestId: ctx.requestId });
    writeAudit(tx, { action: "service.status", actor, targetType: "serviceJob", targetId: job.id, summary: `${job.code}: ${job.status} → ${input.to}`, reason: input.overrideReason ?? null, requestId: ctx.requestId });
    return { serviceId: job.id, status: next.status };
  });
}

export async function addServiceTimelineEvent(ctx: CommandContext, input: z.output<typeof timelineNoteSchema>) {
  requirePermission(ctx, "services.update");
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { job } = await loadJob(tx, ctx, input.serviceId);
    const prefix = `customers/${job.customerId}/services/${job.id}/`;
    if (input.attachments.some((p) => !isAllowedAttachment(p, prefix))) throw new AppError("VALIDATION_FAILED", "Invalid attachment path.");
    const id = addTimeline(tx, job, { type: "note", message: input.note, visibility: input.visibility, attachments: input.attachments, actor });
    return { eventId: id };
  });
}

export async function addInternalNote(ctx: CommandContext, input: z.output<typeof internalNoteSchema>) {
  requirePermission(ctx, "services.view");
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref } = await loadJob(tx, ctx, input.serviceId);
    const noteRef = ref.collection(COLLECTIONS.serviceInternal).doc();
    tx.create(noteRef, { id: noteRef.id, note: input.note, actor, at: FieldValue.serverTimestamp() });
    return { noteId: noteRef.id };
  });
}

/* ================================ diagnosis ================================= */

export async function createDiagnosis(ctx: CommandContext, input: z.output<typeof diagnosisSchema>) {
  requirePermission(ctx, "diagnosis.create");
  const actor = actorOf(ctx);
  const settings = await getSettings();
  return db().runTransaction(async (tx) => {
    const { ref, job: loaded } = await loadJob(tx, ctx, input.serviceId);
    let job = loaded;
    const prefix = `customers/${job.customerId}/services/${job.id}/diagnosis/`;
    if (input.attachments.some((p) => !isAllowedAttachment(p, prefix))) throw new AppError("VALIDATION_FAILED", "Invalid attachment path.");
    if (!["ASSIGNED_TO_TECHNICIAN", "DIAGNOSIS_PENDING", "DIAGNOSIS_IN_PROGRESS"].includes(job.status)) {
      throw new AppError("INVALID_TRANSITION", "Diagnosis can only be recorded after assignment and before an estimate.", { rule: "INVALID_TRANSITION" });
    }
    const dRef = db().collection(COLLECTIONS.diagnoses).doc();
    tx.create(dRef, {
      id: dRef.id,
      ...input,
      customerId: job.customerId,
      dealerId: job.dealerId,
      riskNotes: input.riskNotes ?? null,
      technicianId: actor.uid,
      technicianName: actor.name,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    if (job.status === "ASSIGNED_TO_TECHNICIAN" || job.status === "DIAGNOSIS_PENDING") {
      job = applyTransition(tx, ref, job, "DIAGNOSIS_IN_PROGRESS", { actor, message: "Diagnosis started", notify: false });
    }
    job = applyTransition(tx, ref, job, "DIAGNOSIS_COMPLETED", { actor, message: `Diagnosis: ${input.rootCause}`, patch: { latestDiagnosisId: dRef.id }, businessName: settings.profile?.businessName });
    addTimeline(tx, job, { type: "diagnosis", message: `Findings: ${input.inspectionFindings}\nRecommended: ${input.recommendedRepair}`, visibility: "internal", attachments: input.attachments, actor });
    writeAudit(tx, { action: "service.diagnosis", actor, targetType: "serviceJob", targetId: job.id, summary: `${job.code} diagnosed`, requestId: ctx.requestId });
    return { diagnosisId: dRef.id };
  });
}

/* ================================ estimates ================================= */

const ESTIMATE_FROM: ServiceStatus[] = ["DIAGNOSIS_COMPLETED", "ESTIMATE_PREPARED", "AWAITING_CUSTOMER_APPROVAL", "REJECTED", "REPAIR_IN_PROGRESS"];
export const APPROVAL_TOKEN_TTL_MS = 72 * 60 * 60 * 1000;

/**
 * Approval tokens expire after 72 hours or the estimate's earlier validity date
 * (end of business day in Asia/Kolkata), whichever comes first.
 */
export function computeApprovalTokenExpiry(validUntil: string, nowMs = Date.now()): Date {
  const ttlExpiryMs = nowMs + APPROVAL_TOKEN_TTL_MS;
  const validUntilMs = Date.parse(`${validUntil}T23:59:59+05:30`);
  const effectiveMs = Number.isFinite(validUntilMs) ? Math.min(ttlExpiryMs, validUntilMs) : ttlExpiryMs;
  if (effectiveMs <= nowMs) {
    throw new AppError("VALIDATION_FAILED", "Estimate validity date must be today or in the future.");
  }
  return new Date(effectiveMs);
}

export function buildApprovalUrl(rawToken: string, baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_URL ?? ""): string {
  const path = `/approve/${encodeURIComponent(rawToken)}`;
  const clean = baseUrl.trim().replace(/\/+$/, "");
  if (!clean || !/^https?:\/\//i.test(clean)) return path;
  return `${clean}${path}`;
}

export async function publishEstimate(ctx: CommandContext, input: z.output<typeof publishEstimateSchema>) {
  requirePermission(ctx, "estimates.create");
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const settings = await getSettings(tx);
    const { ref, job: loaded } = await loadJob(tx, ctx, input.serviceId);
    let job = loaded;
    if (!ESTIMATE_FROM.includes(job.status)) throw new AppError("INVALID_TRANSITION", "An estimate cannot be published at this stage.", { rule: "INVALID_TRANSITION" });
    const prevSnap = job.currentEstimateId ? await tx.get(db().collection(COLLECTIONS.estimates).doc(job.currentEstimateId)) : null;
    // Read existing approval tokens before any writes so prior links are revoked atomically.
    const existingTokens = await tx.get(db().collection(COLLECTIONS.estimateApprovalTokens).where("serviceId", "==", job.id).limit(50));
    const number = await reserveNumber(tx, "estimate", settings.numbering.estimate);
    let totals;
    try {
      totals = calculateEstimate(input.lines, input.discountPaise, settings.tax.gstRateBps);
    } catch (e) {
      throw new AppError("VALIDATION_FAILED", (e as Error).message);
    }
    const expiresAtDate = computeApprovalTokenExpiry(input.validUntil, ctx.now.getTime());
    const rawToken = randomToken(32);
    const tokenHash = sha256(rawToken);
    const prev = prevSnap?.exists ? (prevSnap.data() as EstimateDoc) : null;
    const version = (prev?.version ?? 0) + 1;

    number.commit();
    for (const tokDoc of existingTokens.docs) {
      if (!tokDoc.get("revokedAt") && !tokDoc.get("usedAt")) {
        tx.update(tokDoc.ref, { revokedAt: FieldValue.serverTimestamp(), revokedReason: "superseded_by_new_estimate" });
      }
    }
    const eRef = db().collection(COLLECTIONS.estimates).doc();
    tx.create(eRef, {
      id: eRef.id,
      code: number.code,
      serviceId: job.id,
      serviceCode: job.code,
      customerId: job.customerId,
      dealerId: job.dealerId,
      version,
      previousEstimateId: prev?.id ?? null,
      lines: input.lines.map((l) => ({ ...l, inventoryItemId: l.inventoryItemId ?? null })),
      subtotalPaise: totals.subtotalPaise,
      discountPaise: totals.discountPaise,
      taxRateBps: settings.tax.gstRateBps,
      taxPaise: totals.taxPaise,
      totalPaise: totals.totalPaise,
      currency: "INR",
      validUntil: input.validUntil,
      notes: input.notes ?? null,
      status: "PUBLISHED",
      decision: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
    });
    // Only the SHA-256 hash is stored in Firestore; the raw token exists only in the one-time approval URL.
    const tokRef = db().collection(COLLECTIONS.estimateApprovalTokens).doc(tokenHash);
    tx.create(tokRef, {
      id: tokenHash,
      tokenHash,
      estimateId: eRef.id,
      estimateCode: number.code,
      estimateVersion: version,
      serviceId: job.id,
      serviceCode: job.code,
      repairId: job.repairId ?? job.code,
      customerId: job.customerId,
      expiresAt: Timestamp.fromDate(expiresAtDate),
      usedAt: null,
      revokedAt: null,
      revokedReason: null,
      decision: null,
      decisionNote: null,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
    });
    // History is preserved: the previous version is only marked SUPERSEDED, never overwritten.
    if (prev && (prev.status === "PUBLISHED" || prev.status === "APPROVED" || prev.status === "REJECTED")) {
      tx.update(db().collection(COLLECTIONS.estimates).doc(prev.id), { status: "SUPERSEDED", supersededBy: eRef.id, updatedAt: FieldValue.serverTimestamp() });
    }
    tx.update(ref, { currentEstimateId: eRef.id, approvedEstimateId: null, approvedEstimateVersion: null, repairDeclined: false });
    job = { ...job, approvedEstimateId: null, repairDeclined: false };
    if (job.status !== "ESTIMATE_PREPARED") job = applyTransition(tx, ref, job, "ESTIMATE_PREPARED", { actor, message: `Estimate ${number.code} v${version} prepared`, notify: false });
    job = applyTransition(tx, ref, job, "AWAITING_CUSTOMER_APPROVAL", { actor, message: "Estimate sent for approval", notify: false });
    const approvalUrl = buildApprovalUrl(rawToken);
    enqueueNotification(tx, {
      dedupeKey: `estimate_sent:${eRef.id}`,
      event: "estimate_sent",
      recipientPhone: job.customerPhone,
      customerId: job.customerId,
      serviceId: job.id,
      locale: job.preferredLocale ?? "en",
      variables: notificationVars(
        job,
        {
          amount: (totals.totalPaise / 100).toFixed(2),
          estimate_code: number.code,
          valid_until: input.validUntil,
          approval_url: approvalUrl,
        },
        settings.profile?.businessName ?? APP_NAME,
      ),
    });
    addTimeline(tx, job, { type: "estimate", message: `Estimate ${number.code} (v${version}) total ₹${(totals.totalPaise / 100).toFixed(2)}`, visibility: "customer", actor });
    writeAudit(tx, { action: "estimate.publish", actor, targetType: "estimate", targetId: eRef.id, summary: `${number.code} v${version} for ${job.code}`, after: totals, requestId: ctx.requestId });
    return {
      estimateId: eRef.id,
      code: number.code,
      version,
      totalPaise: totals.totalPaise,
      approvalPath: `/approve/${rawToken}`,
      approvalExpiresAt: expiresAtDate.toISOString(),
    };
  });
}

export interface EstimateDecisionTxArgs {
  eRef: DocumentReference;
  est: EstimateDoc;
  jobRef: DocumentReference;
  job: ServiceJobDoc;
  actor: Actor;
  decision: "approve" | "reject";
  channel: "portal" | "approval_link" | "whatsapp" | "in_person" | "phone";
  note: string | null;
  businessName?: string;
  requestId?: string;
  auditAfter?: Record<string, unknown>;
}

/** Shared transactional write for estimate approval/rejection (used by staff/portal and secure customer approval links). */
export function applyEstimateDecisionInTx(tx: Transaction, args: EstimateDecisionTxArgs): ServiceJobDoc {
  const { eRef, est, jobRef, actor, decision, channel, note, businessName, requestId, auditAfter } = args;
  let job = args.job;
  const approve = decision === "approve";
  const decisionRecord = { decision, by: actor, at: FieldValue.serverTimestamp(), channel, note };
  tx.update(eRef, { status: approve ? "APPROVED" : "REJECTED", decision: decisionRecord, updatedAt: FieldValue.serverTimestamp() });
  const aRef = db().collection(COLLECTIONS.estimateApprovals).doc();
  tx.create(aRef, {
    id: aRef.id,
    estimateId: est.id,
    estimateCode: est.code,
    version: est.version,
    totalPaise: est.totalPaise,
    serviceId: est.serviceId,
    customerId: est.customerId,
    dealerId: est.dealerId,
    decision,
    channel,
    note,
    actor,
    at: FieldValue.serverTimestamp(),
  });
  if (approve) {
    const isDealerJob = !!job.dealerId;
    const charges = isDealerJob && typeof job.dealerPricePaise === "number" ? job.dealerPricePaise : est.totalPaise;
    const delta = charges - job.finance.chargesTotalPaise;
    tx.update(jobRef, { approvedEstimateId: est.id, approvedEstimateVersion: est.version, "finance.chargesTotalPaise": charges });
    if (!isDealerJob && delta !== 0) bumpSummary(tx, { outstandingPaise: inc(delta) });
    job = { ...job, approvedEstimateId: est.id, finance: { ...job.finance, chargesTotalPaise: charges } };
    job = applyTransition(tx, jobRef, job, "APPROVED", { actor, message: `Estimate v${est.version} approved (${channel})`, businessName });
    job = applyTransition(tx, jobRef, job, "REPAIR_PENDING", { actor, message: "Repair queued", notify: false });
  } else {
    tx.update(jobRef, { repairDeclined: true });
    job = applyTransition(tx, jobRef, { ...job, repairDeclined: true }, "REJECTED", { actor, message: `Estimate v${est.version} rejected${note ? `: ${note}` : ""}`, businessName });
  }
  addTimeline(tx, job, { type: "approval", message: `${approve ? "Approved" : "Rejected"} ${est.code} v${est.version}`, visibility: "customer", actor });
  notifyInApp(tx, { recipientRole: "admin", title: `Estimate ${approve ? "approved" : "rejected"} · ${job.code}`, body: `${est.code} v${est.version}`, link: `/admin/services/${job.id}` });
  if (job.assignedTechnicianId) {
    notifyInApp(tx, { recipientUid: job.assignedTechnicianId, title: `Estimate ${approve ? "approved" : "rejected"} · ${job.code}`, body: `${est.code} v${est.version}`, link: `/staff/job-details/${job.id}` });
  }
  writeAudit(tx, {
    action: `estimate.${decision}`,
    actor,
    targetType: "estimate",
    targetId: est.id,
    summary: `${est.code} v${est.version} ${decision} via ${channel}`,
    after: { version: est.version, channel, ...(auditAfter ?? {}) },
    requestId,
  });
  return job;
}

/** Approval/rejection recorded by an authenticated dealer, customer, or authorized staff member. */
export async function recordCustomerApproval(ctx: CommandContext, input: z.output<typeof estimateDecisionSchema>) {
  const caller = ctx.caller;
  if (!caller) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  const actor = actorOf(ctx);
  const settings = await getSettings();
  return db().runTransaction(async (tx) => {
    const eRef = db().collection(COLLECTIONS.estimates).doc(input.estimateId);
    const eSnap = await tx.get(eRef);
    if (!eSnap.exists) throw notFound("Estimate");
    const est = eSnap.data() as EstimateDoc;
    // Ownership: the customer, the owning dealer, or staff/admin with estimates.approve on their behalf.
    if (caller.role === "customer") {
      if (est.customerId !== caller.customerId || input.channel !== "portal") throw notFound("Estimate");
    } else if (caller.role === "dealer") {
      if (!est.dealerId || est.dealerId !== caller.dealerId || input.channel !== "portal") throw notFound("Estimate");
      const dealerSnap = await tx.get(db().collection(COLLECTIONS.dealerProfiles).doc(caller.dealerId));
      if (!dealerSnap.exists || dealerSnap.get("status") !== "active") {
        throw forbidden("Your dealer account is not active.");
      }
    } else {
      requirePermission(ctx, "estimates.approve");
      if (input.channel === "portal") throw new AppError("VALIDATION_FAILED", "Record how the customer gave their decision (in person, phone or WhatsApp).");
    }
    const ref = serviceRef(est.serviceId);
    const jSnap = await tx.get(ref);
    if (!jSnap.exists) throw notFound("Service job");
    const job = { ...(jSnap.data() as ServiceJobDoc), id: jSnap.id };
    const activeTokens = await tx.get(db().collection(COLLECTIONS.estimateApprovalTokens).where("estimateId", "==", est.id).limit(20));

    if (est.status !== "PUBLISHED" || job.currentEstimateId !== est.id) throw new AppError("CONFLICT", "This estimate is no longer awaiting a decision.", { rule: "ESTIMATE_NOT_PENDING" });
    if (est.version !== input.version) throw new AppError("CONFLICT", "The estimate was revised. Please review the latest version.", { rule: "VERSION_MISMATCH" });
    if (est.validUntil < new Date().toISOString().slice(0, 10)) throw new AppError("BUSINESS_RULE", "This estimate has expired. Ask the service center for a new one.", { rule: "ESTIMATE_EXPIRED" });
    if (job.status !== "AWAITING_CUSTOMER_APPROVAL") throw new AppError("INVALID_TRANSITION", "The service is not awaiting approval.", { rule: "INVALID_TRANSITION" });

    for (const tokDoc of activeTokens.docs) {
      if (!tokDoc.get("revokedAt") && !tokDoc.get("usedAt")) {
        tx.update(tokDoc.ref, { revokedAt: FieldValue.serverTimestamp(), revokedReason: `decided_via_${input.channel}` });
      }
    }
    const nextJob = applyEstimateDecisionInTx(tx, {
      eRef,
      est,
      jobRef: ref,
      job,
      actor,
      decision: input.decision,
      channel: input.channel,
      note: input.note ?? null,
      businessName: settings.profile?.businessName,
      requestId: ctx.requestId,
    });
    return { estimateId: est.id, decision: input.decision, status: nextJob.status };
  });
}

/* ============================ repair, parts, testing ======================== */

export async function recordRepairUpdate(ctx: CommandContext, input: z.output<typeof repairUpdateSchema>) {
  requirePermission(ctx, "services.update");
  const actor = actorOf(ctx);
  const settings = await getSettings();
  return db().runTransaction(async (tx) => {
    const { ref, job: loaded } = await loadJob(tx, ctx, input.serviceId);
    let job = loaded;
    const prefix = `customers/${job.customerId}/services/${job.id}/repair/`;
    if (input.attachments.some((p) => !isAllowedAttachment(p, prefix))) throw new AppError("VALIDATION_FAILED", "Invalid attachment path.");
    if (input.startRepair) job = applyTransition(tx, ref, job, "REPAIR_IN_PROGRESS", { actor, message: "Repair started", businessName: settings.profile?.businessName });
    if (!["REPAIR_IN_PROGRESS", "PARTS_REQUIRED", "PARTS_ORDERED", "PARTS_RECEIVED", "TESTING_FAILED"].includes(job.status)) {
      throw new AppError("INVALID_TRANSITION", "Repair updates can only be added while the repair is in progress.", { rule: "INVALID_TRANSITION" });
    }
    const eventId = addTimeline(tx, job, { type: "repair_update", message: input.message, visibility: input.visibility, attachments: input.attachments, actor });
    if (input.partsDelayed) {
      enqueueNotification(tx, { dedupeKey: `parts_delayed:${job.id}:${eventId}`, event: "parts_delayed", recipientPhone: job.customerPhone, customerId: job.customerId, serviceId: job.id, locale: job.preferredLocale ?? "en", variables: notificationVars(job, {}, settings.profile?.businessName) });
    }
    if (input.markCompleted) {
      if (job.status !== "REPAIR_IN_PROGRESS") job = applyTransition(tx, ref, job, "REPAIR_IN_PROGRESS", { actor, message: "Repair resumed", notify: false });
      job = applyTransition(tx, ref, job, "REPAIR_COMPLETED", { actor, message: "Repair completed", businessName: settings.profile?.businessName });
    }
    // Send a customer-visible repair progress WhatsApp notification only when no dedicated status/delay notification was already queued for this update.
    if (input.visibility === "customer" && !input.startRepair && !input.markCompleted && !input.partsDelayed) {
      enqueueNotification(tx, {
        dedupeKey: `repair_progress_update:${job.id}:${eventId}`,
        event: "repair_progress_update",
        recipientPhone: job.customerPhone,
        customerId: job.customerId,
        serviceId: job.id,
        locale: job.preferredLocale ?? "en",
        variables: notificationVars(job, { update_summary: input.message.slice(0, 240) }, settings.profile?.businessName ?? APP_NAME),
      });
    }
    return { serviceId: job.id, status: job.status };
  });
}

export async function requestParts(ctx: CommandContext, input: z.output<typeof requestPartsSchema>) {
  requirePermission(ctx, "services.update");
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref, job: loaded } = await loadJob(tx, ctx, input.serviceId);
    let job = loaded;
    const rRef = ref.collection("partRequests").doc();
    tx.create(rRef, { id: rRef.id, items: input.items, note: input.note ?? null, ordered: input.ordered, actor, at: FieldValue.serverTimestamp(), status: input.ordered ? "ORDERED" : "REQUESTED" });
    if (job.status === "REPAIR_PENDING") job = applyTransition(tx, ref, job, "REPAIR_IN_PROGRESS", { actor, message: "Repair started", notify: false });
    if (job.status !== "PARTS_REQUIRED") job = applyTransition(tx, ref, job, "PARTS_REQUIRED", { actor, message: `Parts required: ${input.items.map((i) => `${i.quantity}× ${i.description}`).join(", ")}` });
    if (input.ordered) job = applyTransition(tx, ref, job, "PARTS_ORDERED", { actor, message: "Parts ordered", notify: false });
    notifyInApp(tx, { recipientRole: "admin", title: `Parts requested · ${job.code}`, body: input.items.map((i) => `${i.quantity}× ${i.description}`).join(", "), link: `/admin/services/${job.id}` });
    return { requestId: rRef.id, status: job.status };
  });
}

export async function markPartsReceived(ctx: CommandContext, input: z.output<typeof partsReceivedSchema>) {
  requirePermission(ctx, "services.update");
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref, job: loaded } = await loadJob(tx, ctx, input.serviceId);
    let job = loaded;
    if (job.status === "PARTS_REQUIRED") job = applyTransition(tx, ref, job, "PARTS_ORDERED", { actor, message: "Parts ordered", notify: false });
    job = applyTransition(tx, ref, job, "PARTS_RECEIVED", { actor, message: input.note ?? "Parts received" });
    job = applyTransition(tx, ref, job, "REPAIR_IN_PROGRESS", { actor, message: "Repair resumed", notify: false });
    return { status: job.status };
  });
}

export async function completeQualityTesting(ctx: CommandContext, input: z.output<typeof qualityTestingSchema>) {
  requirePermission(ctx, "services.update");
  const actor = actorOf(ctx);
  const settings = await getSettings();
  return db().runTransaction(async (tx) => {
    const { ref, job: loaded } = await loadJob(tx, ctx, input.serviceId);
    let job = loaded;
    const prefix = `customers/${job.customerId}/services/${job.id}/testing/`;
    if (input.attachments.some((p) => !isAllowedAttachment(p, prefix))) throw new AppError("VALIDATION_FAILED", "Invalid attachment path.");
    if (job.status === "REPAIR_COMPLETED") job = applyTransition(tx, ref, job, "QUALITY_TESTING", { actor, message: "Quality testing started", businessName: settings.profile?.businessName });
    if (job.status !== "QUALITY_TESTING") throw new AppError("INVALID_TRANSITION", "The repair must be completed before testing.", { rule: "INVALID_TRANSITION" });
    const passed = input.result === "passed";
    const tRef = ref.collection("tests").doc();
    tx.create(tRef, { id: tRef.id, result: input.result, checks: input.checks, notes: input.notes ?? null, attachments: input.attachments, actor, at: FieldValue.serverTimestamp() });
    job = applyTransition(tx, ref, job, passed ? "TESTING_PASSED" : "TESTING_FAILED", {
      actor,
      message: passed ? "All quality checks passed" : `Testing failed${input.notes ? `: ${input.notes}` : ""}`,
      visibility: passed ? "customer" : "internal",
      patch: { testingPassed: passed },
      businessName: settings.profile?.businessName,
    });
    addTimeline(tx, job, { type: "testing", message: Object.entries(input.checks).map(([k, v]) => `${k}: ${v ? "OK" : "FAIL"}`).join(", ") || input.result, visibility: "internal", attachments: input.attachments, actor });
    return { status: job.status };
  });
}

export async function markReadyForCollection(ctx: CommandContext, input: z.output<typeof serviceIdSchema>) {
  requirePermission(ctx, "services.update");
  const actor = actorOf(ctx);
  const settings = await getSettings();
  return db().runTransaction(async (tx) => {
    const { ref, job } = await loadJob(tx, ctx, input.serviceId);
    const amountDue = Math.max(0, job.finance.chargesTotalPaise - job.finance.netPaidPaise);
    const next = applyTransition(tx, ref, job, "READY_FOR_COLLECTION", {
      actor,
      message: input.note ?? "Ready for collection",
      patch: { readyAt: FieldValue.serverTimestamp() },
      businessName: settings.profile?.businessName,
      vars: { amount: (amountDue / 100).toFixed(2) },
    });
    return { status: next.status };
  });
}

/** Handover. Requires a zero balance for customer jobs (dealer jobs are billed to the dealer ledger). */
export async function completeServiceDelivery(ctx: CommandContext, input: z.output<typeof deliverySchema>) {
  requirePermission(ctx, "services.update");
  if (input.overrideReason && ctx.caller!.role !== "admin") throw forbidden("Only an admin can override delivery checks.");
  const actor = actorOf(ctx);
  const settings = await getSettings();
  return db().runTransaction(async (tx) => {
    const { ref, job: loaded } = await loadJob(tx, ctx, input.serviceId, { requireAssignment: false });
    let job = loaded;
    const dealerRead = job.dealerId ? await readDealerForLedger(tx, job.dealerId) : null;
    const bookingRef = job.source.type === "booking" && job.source.refId ? db().collection(COLLECTIONS.bookings).doc(job.source.refId) : null;
    const bookingSnap = bookingRef ? await tx.get(bookingRef) : null;
    const isDealerJob = !!job.dealerId;
    const warrantyDays = job.repairDeclined ? 0 : (input.warrantyDays ?? settings.warranty.defaultDays);
    const guard = isDealerJob ? { netPaidPaise: job.finance.chargesTotalPaise } : {};

    job = applyTransition(tx, ref, job, "DELIVERED", {
      actor,
      message: `Delivered to ${input.collectedBy}${input.handoverNote ? ` — ${input.handoverNote}` : ""}`,
      overrideReason: input.overrideReason,
      guard,
      patch: {
        deliveredAt: FieldValue.serverTimestamp(),
        collectedBy: input.collectedBy,
        warranty: warrantyDays > 0 ? { days: warrantyDays, until: Timestamp.fromMillis(Date.now() + warrantyDays * 86_400_000) } : null,
      },
      businessName: settings.profile?.businessName,
      requestId: ctx.requestId,
    });
    bumpDaily(tx, { servicesDelivered: 1 });
    bumpSummary(tx, { totals: { completedServices: inc(1) } });
    if (warrantyDays > 0) {
      job = applyTransition(tx, ref, job, "WARRANTY_ACTIVE", { actor, message: `Warranty active for ${warrantyDays} days`, guard, vars: { warranty_days: String(warrantyDays) }, businessName: settings.profile?.businessName });
    }
    if (bookingRef && bookingSnap?.exists && bookingSnap.get("status") === "CONVERTED_TO_SERVICE") {
      tx.update(bookingRef, { status: "COMPLETED", updatedAt: FieldValue.serverTimestamp() });
      bumpSummary(tx, { bookingsByStatus: { CONVERTED_TO_SERVICE: inc(-1), COMPLETED: inc(1) } });
    }
    if (isDealerJob && dealerRead && job.finance.chargesTotalPaise > 0) {
      postDealerTxnInTx(tx, dealerRead, { type: "CHARGE", amountPaise: job.finance.chargesTotalPaise, serviceId: job.id, reference: job.code, notes: "Service charges on delivery", actor });
    }
    writeAudit(tx, { action: "service.deliver", actor, targetType: "serviceJob", targetId: job.id, summary: `${job.code} delivered`, reason: input.overrideReason ?? null, requestId: ctx.requestId });
    return { status: job.status };
  });
}
