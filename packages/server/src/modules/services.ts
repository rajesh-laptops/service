import { calculateEstimate, canStaffActOnJob, canTransitionService, CUSTOMER_STATUSES, CUSTOMER_STATUS_LABEL, CUSTOMER_STATUS_TARGET, customerStatusOf, customerStepOf, isServiceActive, planStatusChange, stagePath, statusPath, type RepairStage, type ServiceGuardContext } from "@lsc/business-rules";
import { COLLECTIONS, type Permission, type ServiceStatus, type TimelineVisibility } from "@lsc/constants";
import { problemCategoryOf, problemSummary } from "@lsc/constants";
import type { Actor, BookingDoc, DealerSubmissionDoc, EstimateApprovalTokenDoc, EstimateDoc, ServiceJobDoc } from "@lsc/shared-types";
import {
  assignTechnicianSchema,
  completeIntakeSchema,
  createWalkInServiceSchema,
  deliverySchema,
  diagnosisSchema,
  estimateDecisionSchema,
  internalNoteSchema,
  isSafeMediaReference,
  issueEstimateApprovalTokenSchema,
  partsReceivedSchema,
  publishEstimateSchema,
  qualityTestingSchema,
  repairUpdateSchema,
  requestPartsSchema,
  revokeEstimateApprovalTokenSchema,
  serviceIdSchema,
  timelineNoteSchema,
  updateEstimatedDeliverySchema,
  updateServiceStatusSchema,
  type setCustomerStatusSchema,
  type z,
} from "@lsc/validation";
import { FieldValue, Timestamp, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { bumpDaily, bumpSummary, inc, serviceStatusDelta } from "../aggregates";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { deterministicId, randomToken, sha256, trackingPathFor } from "../crypto";
import { assertRule, AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { pickAvailableTechnician } from "./assignment";
import { reserveNumber, reserveUniqueRepairId } from "../ids";
import { notifyInApp } from "../notifications/outbox";
import { getSettings } from "../settings";
import { addDaysKey, businessDateKey, istInstant } from "../time";
import { addTimeline, serviceRef } from "../timeline";
import { postDealerTxnInTx, readDealerForLedger } from "./dealers";
import { resolveCustomer, upsertCustomer } from "./customers";

/* ================================ helpers ================================== */

/** Customer notification triggered when a job enters a status. */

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
  o: { actor: Actor; message?: string; visibility?: TimelineVisibility; overrideReason?: string | null; patch?: Record<string, unknown>; guard?: Partial<ServiceGuardContext>; notify?: boolean; businessName?: string; vars?: Record<string, string>; requestId?: string; adminCorrection?: boolean },
): ServiceJobDoc {
  const from = job.status;
  // An admin correction (e.g. moving a repair back a step) skips the workflow graph; it always
  // carries a reason and is written to the audit log below.
  if (!o.adminCorrection) assertRule(canTransitionService(from, to, guardContext(job, o.guard), !!o.overrideReason));
  const patch: Record<string, unknown> = { status: to, customerStatus: customerStatusOf(to), lastStatusAt: FieldValue.serverTimestamp(), lastStatusBy: { uid: o.actor.uid, name: o.actor.name, role: o.actor.role }, updatedAt: FieldValue.serverTimestamp(), updatedBy: o.actor.uid, ...o.patch };
  if (to === "ON_HOLD") patch.holdFromStatus = from;
  if (from === "ON_HOLD") patch.holdFromStatus = null;
  tx.update(ref, patch);
  const message = o.message ?? (o.overrideReason ? `Status changed (override: ${o.overrideReason})` : "Status updated");
  addTimeline(tx, job, { type: "status", fromStatus: from, toStatus: to, message, visibility: o.visibility ?? "customer", actor: o.actor });
  bumpSummary(tx, serviceStatusDelta(from, to));
  if (job.assignedTechnicianId) {
    const delta = (isServiceActive(to) ? 1 : 0) - (isServiceActive(from) ? 1 : 0);
    if (delta !== 0 && hasStaffProfile(job as { assignedTechnicianRole?: string | null })) tx.set(db().collection(COLLECTIONS.staffProfiles).doc(job.assignedTechnicianId), { activeJobs: inc(delta) }, { merge: true });
  }
  if (job.source.type === "dealer" && job.source.refId) {
    tx.update(db().collection(COLLECTIONS.dealerSubmissions).doc(job.source.refId), { serviceStatus: to, updatedAt: FieldValue.serverTimestamp() });
  }
  if (o.overrideReason) {
    writeAudit(tx, { action: "service.override", actor: o.actor, targetType: "serviceJob", targetId: job.id, summary: `${job.code}: ${from} → ${to} (override)`, reason: o.overrideReason, requestId: o.requestId });
  }
  return { ...job, ...(patch as Partial<ServiceJobDoc>), status: to, holdFromStatus: to === "ON_HOLD" ? from : from === "ON_HOLD" ? null : job.holdFromStatus };
}

const STAGE_LABEL: Record<RepairStage, string> = {
  received: "Received",
  diagnosis: "Diagnosis",
  estimate: "Estimate",
  approval: "Customer approval",
  repair: "Repair in progress",
  repaired: "Repaired",
  quality_check: "Quality check",
  ready: "Ready to collect",
  payment: "Payment",
  delivered: "Delivered",
};

/**
 * Shop owner's one-tap stage change: walks the allowed status chain to the requested stage inside
 * the caller's transaction, recording every step in the history. Intermediate steps are internal;
 * the final step is customer-visible. Business guards (e.g. testing before "ready") apply to staff;
 * an admin's skip is recorded as an audited override.
 */
export function moveJobToStage(tx: Transaction, ref: DocumentReference, job: ServiceJobDoc, stage: RepairStage, ctx: CommandContext, note?: string | null, allowSkip = false): ServiceJobDoc {
  const path = stagePath(job.status, stage);
  if (path === null) throw new AppError("INVALID_TRANSITION", `This repair can't be moved back to "${STAGE_LABEL[stage]}" from here.`, { rule: "INVALID_TRANSITION", expose: true });
  return walkJobPath(tx, ref, job, path, ctx, { label: STAGE_LABEL[stage], note: note ?? null, allowSkip });
}

/**
 * Applies a chain of status changes inside the caller's transaction, recording every step in the
 * history (intermediate steps internal, the last one with the chosen visibility). Business guards
 * (e.g. testing before "ready") apply to staff; an admin's skip is recorded as an audited override.
 */
function walkJobPath(
  tx: Transaction,
  ref: DocumentReference,
  job: ServiceJobDoc,
  path: ServiceStatus[],
  ctx: CommandContext,
  o: { label: string; note: string | null; visibility?: TimelineVisibility; overrideReason?: string | null; allowSkip?: boolean },
): ServiceJobDoc {
  const actor = actorOf(ctx);
  const isAdmin = ctx.caller?.role === "admin" || !!o.allowSkip;
  let current = job;
  path.forEach((to, i) => {
    const last = i === path.length - 1;
    const check = canTransitionService(current.status, to, guardContext(current));
    if (!check.ok && !isAdmin) throw new AppError("BUSINESS_RULE", check.message, { rule: check.code, expose: true });
    current = applyTransition(tx, ref, current, to, {
      actor,
      message: last ? (o.note ? `${o.label} — ${o.note}` : o.label) : `Moved on to ${o.label}`,
      visibility: last ? (o.visibility ?? "customer") : "internal",
      overrideReason: check.ok ? null : (o.overrideReason ?? `Set to ${o.label} by ${actor.name}`),
      patch: to === "DELIVERED" ? { deliveredAt: FieldValue.serverTimestamp() } : to === "TESTING_PASSED" ? { testingPassed: true } : to === "INTAKE_COMPLETED" ? { intakeCompleted: true } : undefined,
      requestId: ctx.requestId,
    });
    if (to === "TESTING_PASSED") current.testingPassed = true;
    if (to === "INTAKE_COMPLETED") current.intakeCompleted = true;
  });
  return current;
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
  problems?: string[];
  dealerPricePaise?: number | null;
}

function writeNewJob(tx: Transaction, ref: DocumentReference, code: string, d: NewJobData, actor: Actor): ServiceJobDoc {
  const doc = {
    id: ref.id,
    code,
    ...d,
    problems: d.problems ?? [],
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
    estimatedDeliveryAt: null,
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
  return { uid, name: snap.get("displayName") as string, role: snap.get("role") as "staff" | "admin" };
}

/**
 * Only staff members have a staff profile. An admin can also take a repair, but writing the job
 * counter for them would create an empty `staffProfiles` record (no name/status) that then shows
 * up — and used to break — the staff and attendance screens.
 */
function hasStaffProfile(job: { assignedTechnicianRole?: string | null }): boolean {
  return job.assignedTechnicianRole !== "admin";
}

function assignInTx(tx: Transaction, ref: DocumentReference, job: ServiceJobDoc, tech: { uid: string; name: string; role?: "staff" | "admin" }, actor: Actor): ServiceJobDoc {
  if (job.assignedTechnicianId === tech.uid) return job; // already assigned: no duplicate counters or messages
  if (job.assignedTechnicianId && isServiceActive(job.status) && hasStaffProfile(job as { assignedTechnicianRole?: string | null })) {
    tx.set(db().collection(COLLECTIONS.staffProfiles).doc(job.assignedTechnicianId), { activeJobs: inc(-1) }, { merge: true });
  }
  if (isServiceActive(job.status) && tech.role !== "admin") tx.set(db().collection(COLLECTIONS.staffProfiles).doc(tech.uid), { activeJobs: inc(1), lastAssignedAt: FieldValue.serverTimestamp() }, { merge: true });
  tx.update(ref, { assignedTechnicianId: tech.uid, assignedTechnicianName: tech.name, assignedTechnicianRole: tech.role ?? null, updatedAt: FieldValue.serverTimestamp() });
  const previous = job.assignedTechnicianName;
  addTimeline(tx, job, { type: "assignment", message: previous ? `Transferred from ${previous} to ${tech.name}` : `Assigned to ${tech.name}`, visibility: "internal", actor });
  notifyInApp(tx, { recipientUid: tech.uid, title: `New job ${job.code}`, body: `${job.laptop.brand} ${job.laptop.model} — ${problemSummary(job.problems, job.problemDescription).slice(0, 80)}`, link: `/staff/job-details/${job.id}` });
  return { ...job, assignedTechnicianId: tech.uid, assignedTechnicianName: tech.name, assignedTechnicianRole: tech.role ?? null } as ServiceJobDoc;
}

/** The single service-creation path for converted bookings and dealer submissions. */
export async function createServiceFromSource(ctx: CommandContext, spec: SourceSpec) {
  const actor = actorOf(ctx);
  // Automatic assignment: the available technician with the lightest workload (or none → unassigned queue).
  const autoTech = spec.assignedTechnicianId ? null : await pickAvailableTechnician().catch(() => null);
  return db().runTransaction(async (tx) => {
    const settings = await getSettings(tx);
    const tech = spec.assignedTechnicianId ? await readTechnician(tx, spec.assignedTechnicianId) : await readTechnician(tx, autoTech?.uid).catch(() => null);
    let data: NewJobData;
    let sourceRef: DocumentReference;
    let customerRes: Awaited<ReturnType<typeof resolveCustomer>> | null = null;
    let prevBookingStatus: string | null = null;
    let dealerSub: DealerSubmissionDoc | null = null;

    let repairIdReservation: Awaited<ReturnType<typeof reserveUniqueRepairId>> | null = null;
    if (spec.kind === "booking") {
      sourceRef = db().collection(COLLECTIONS.bookings).doc(spec.bookingId);
      const snap = await tx.get(sourceRef);
      if (!snap.exists) throw notFound("Booking");
      const b = snap.data() as BookingDoc;
      if (b.serviceId) return { serviceId: b.serviceId, code: b.serviceCode, repairId: b.repairId ?? null, duplicate: true };
      if (!["NEW", "CONFIRMED", "RESCHEDULED"].includes(b.status)) throw new AppError("INVALID_TRANSITION", `A ${b.status} booking cannot be converted.`, { rule: "INVALID_TRANSITION" });
      prevBookingStatus = b.status;
      if (!b.repairId) repairIdReservation = await reserveUniqueRepairId(tx, "service");
      data = {
        repairId: b.repairId || repairIdReservation!.repairId,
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
      repairIdReservation = await reserveUniqueRepairId(tx, "service");
      data = {
        repairId: repairIdReservation.repairId,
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
        problems: dealerSub.problems ?? [],
        dealerPricePaise: dealerSub.dealerPricePaise,
      };
    }
    const number = await reserveNumber(tx, "service", settings.numbering.service);
    const ref = db().collection(COLLECTIONS.serviceJobs).doc();

    // ---- writes ----
    number.commit();
    repairIdReservation?.commit(ref.id);
    if (customerRes) {
      // End customers of dealers never receive WhatsApp from us unless they opt in themselves.
      const c = upsertCustomer(tx, customerRes, { name: data.customerName, phone: data.customerPhone, locale: data.preferredLocale, consent: false, consentSource: "dealer_submission" }, { services: 1 });
      data.customerId = c.id;
    } else {
      tx.update(db().collection(COLLECTIONS.customerProfiles).doc(data.customerId), { "stats.services": inc(1), updatedAt: FieldValue.serverTimestamp() });
    }
    let job = writeNewJob(tx, ref, number.code, data, actor);
    if (spec.kind === "booking") {
      tx.update(sourceRef, { status: "CONVERTED_TO_SERVICE", serviceId: ref.id, serviceCode: number.code, updatedAt: FieldValue.serverTimestamp() });
      tx.create(sourceRef.collection("events").doc(), { fromStatus: prevBookingStatus, toStatus: "CONVERTED_TO_SERVICE", message: `Converted to service ${number.code}`, internal: false, actor, at: FieldValue.serverTimestamp() });
      bumpSummary(tx, { bookingsByStatus: { CONVERTED_TO_SERVICE: inc(1), [prevBookingStatus!]: inc(-1) } });
    } else {
      tx.update(sourceRef, { status: "CONVERTED_TO_SERVICE", serviceId: ref.id, serviceCode: number.code, serviceStatus: "SERVICE_CREATED", updatedAt: FieldValue.serverTimestamp() });
    }
    if (tech) job = assignInTx(tx, ref, job, tech, actor);
    writeAudit(tx, { action: "service.create", actor, targetType: "serviceJob", targetId: ref.id, summary: `${number.code} (${data.repairId}) created from ${spec.kind}`, requestId: ctx.requestId });
    return { serviceId: ref.id, code: number.code, repairId: data.repairId, duplicate: false };
  });
}

/**
 * Intake photos also go into the repair's Photos gallery (serviceJobs/{id}/photos), so admin and
 * staff see them live with the other laptop photos — not only inside the intake checklist.
 */
function recordIntakePhotos(tx: Transaction, ref: DocumentReference, job: ServiceJobDoc, urls: readonly string[], actor: Actor) {
  if (!urls.length) return;
  for (const url of urls) {
    const photoRef = ref.collection("photos").doc();
    tx.create(photoRef, {
      id: photoRef.id,
      serviceId: job.id,
      repairId: job.repairId ?? null,
      laptopId: job.laptopId ?? null,
      serviceCode: job.code,
      dealerId: job.dealerId ?? null,
      url,
      category: "condition",
      caption: "At registration",
      uploadedBy: actor,
      removed: false,
      createdAt: FieldValue.serverTimestamp(),
    });
  }
  tx.update(ref, { photoCount: FieldValue.increment(urls.length) });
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

function validateIntakePhotos(paths: string[], customerId: string, serviceId: string) {
  const prefix = `customers/${customerId}/services/${serviceId}/intake/`;
  if (paths.some((p) => !isAllowedAttachment(p, prefix))) throw new AppError("VALIDATION_FAILED", "Intake photos must be uploaded to the service intake folder.");
}

/** Walk-in: create customer (if new) + service + completed intake through the same creation logic. */
export async function createWalkInService(ctx: CommandContext, input: z.output<typeof createWalkInServiceSchema>) {
  requirePermission(ctx, "services.create");
  const actor = actorOf(ctx);
  const ref = db().collection(COLLECTIONS.serviceJobs).doc(deterministicId("walkin", ctx.caller!.uid, input.clientRequestId));
  const autoTech = input.assignedTechnicianId ? null : await pickAvailableTechnician().catch(() => null);
  return db().runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    if (existing.exists) {
      return {
        serviceId: ref.id,
        code: existing.get("code") as string,
        repairId: (existing.get("repairId") as string | undefined) ?? null,
        duplicate: true,
      };
    }
    const settings = await getSettings(tx);
    const tech = input.assignedTechnicianId ? await readTechnician(tx, input.assignedTechnicianId) : await readTechnician(tx, autoTech?.uid).catch(() => null);
    const customerRes = await resolveCustomer(tx, input.customer.phone);
    const number = await reserveNumber(tx, "service", settings.numbering.service);
    const repairIdReservation = await reserveUniqueRepairId(tx, "service");
    const walkInRepairId = repairIdReservation.repairId;
    // Photos are uploaded before the job id exists, so walk-ins use a pending folder keyed by request id.
    const pendingPrefix = `customers/pending/${input.clientRequestId}/intake/`;
    if (input.intake.photos.some((p) => !isAllowedAttachment(p, pendingPrefix))) throw new AppError("VALIDATION_FAILED", "Invalid photo path.");

    number.commit();
    repairIdReservation.commit(ref.id);
    const c = upsertCustomer(tx, customerRes, { name: input.customer.name, phone: input.customer.phone, email: input.customer.email ?? null, locale: input.customer.preferredLocale, consent: input.customer.whatsappConsent, consentSource: "walk_in" }, { services: 1 });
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
      // The report category follows the first picked problem unless one was chosen explicitly.
      problemCategory: input.problemCategory !== "other" ? input.problemCategory : (input.problems.map(problemCategoryOf).find(Boolean) ?? "other"),
      problemDescription: input.problemDescription,
      problems: input.problems,
    }, actor);
    // Quick counter flow: condition checks are optional ("not checked"); the problem doubles as the reported issue.
    const intake = { ...input.intake, customerReportedIssue: input.intake.customerReportedIssue || problemSummary(input.problems, input.problemDescription) } as z.output<typeof completeIntakeSchema>["intake"];
    tx.create(db().collection(COLLECTIONS.serviceIntake).doc(ref.id), intakeDoc(job, intake, actor));
    recordIntakePhotos(tx, ref, job, intake.photos ?? [], actor);
    job = applyTransition(tx, ref, job, "LAPTOP_RECEIVED", {
      actor,
      message: "Laptop received at the counter",
      patch: { receivedAt: FieldValue.serverTimestamp(), estimatedAmountPaise: input.estimatedAmountPaise ?? null },
      notify: false,
    });
    job.estimatedAmountPaise = input.estimatedAmountPaise ?? null;
    job = applyTransition(tx, ref, job, "INTAKE_COMPLETED", { actor, message: "Intake checklist completed", patch: { intakeCompleted: true }, guard: { intakeCompleted: true } });
    job.intakeCompleted = true;
    if (tech) {
      job = assignInTx(tx, ref, job, tech, actor);
      job = applyTransition(tx, ref, job, "ASSIGNED_TO_TECHNICIAN", { actor, message: `Assigned to technician`, notify: false });
    }
    // Staff or admin can register a laptop that is already in repair / ready / delivered without being blocked by intermediate guards or invoicing.
    if (input.initialStage !== "received") {
      job = moveJobToStage(tx, ref, job, input.initialStage, ctx, "Set at registration", true);
      if (input.initialStage === "delivered") {
        bumpDaily(tx, { servicesDelivered: 1 });
        bumpSummary(tx, { totals: { completedServices: inc(1) } });
      }
    }
    writeAudit(tx, { action: "service.walk_in", actor, targetType: "serviceJob", targetId: ref.id, summary: `${number.code} (${walkInRepairId}) walk-in registered`, requestId: ctx.requestId });
    return { serviceId: ref.id, code: number.code, repairId: walkInRepairId, duplicate: false };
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
    recordIntakePhotos(tx, ref, job, input.intake.photos ?? [], actor);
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
  const actor = actorOf(ctx);
  const settings = await getSettings();
  return db().runTransaction(async (tx) => {
    const { ref, job } = await loadJob(tx, ctx, input.serviceId);
    if (job.deleted) throw new AppError("NOT_FOUND", "This repair was deleted.", { expose: true });
    if (job.status === input.to) return { serviceId: job.id, status: job.status };
    // Pre-read dealer user UID before any writes so Firestore transaction ordering holds.
    let dealerUid: string | null = null;
    if (job.source.type === "dealer" && job.dealerId) {
      const dealerSnap = await tx.get(db().collection(COLLECTIONS.dealerProfiles).doc(job.dealerId));
      dealerUid = (dealerSnap.get("uid") as string | null | undefined) ?? null;
    }
    // Money is never skipped silently: delivering with an unpaid balance needs a recorded reason.
    const due = (job.finance?.chargesTotalPaise ?? 0) - (job.finance?.netPaidPaise ?? 0);
    if (input.to === "DELIVERED" && due > 0 && !input.overrideReason) {
      throw new AppError("BUSINESS_RULE", `₹${(due / 100).toLocaleString("en-IN")} is still due. Record the payment first, or enter an admin reason to deliver anyway.`, { rule: "BALANCE_DUE", expose: true });
    }
    let next: ServiceJobDoc;
    const direct = canTransitionService(job.status, input.to, guardContext(job), !!input.overrideReason).ok;
    const plan = direct ? null : planStatusChange(job.status, input.to, ctx.caller!.role === "admin", job.holdFromStatus ?? null);
    if (direct) {
      next = applyTransition(tx, ref, job, input.to, { actor, message: input.note ?? undefined, visibility: input.visibility, overrideReason: input.overrideReason, businessName: settings.profile?.businessName, requestId: ctx.requestId });
    } else if (plan!.kind === "walk") {
      // Not a direct step (e.g. Repair in progress → Delivered): walk the workflow so every stage is recorded.
      next = walkJobPath(tx, ref, job, (plan as { path: ServiceStatus[] }).path, ctx, { label: statusLabel(input.to), note: input.note ?? null, visibility: input.visibility, overrideReason: input.overrideReason ?? null });
    } else if (plan!.kind === "correction") {
      // Admin correction: going back a step or fixing a wrong status. Recorded with a reason.
      const reason = input.overrideReason || `Corrected by admin: ${statusLabel(job.status)} → ${statusLabel(input.to)}`;
      next = applyTransition(tx, ref, job, input.to, {
        actor,
        message: input.note ? `${statusLabel(input.to)} — ${input.note}` : statusLabel(input.to),
        visibility: input.visibility,
        overrideReason: reason,
        adminCorrection: true,
        patch: input.to === "DELIVERED" ? { deliveredAt: FieldValue.serverTimestamp() } : undefined,
        businessName: settings.profile?.businessName,
        requestId: ctx.requestId,
      });
    } else {
      throw new AppError("INVALID_TRANSITION", `A repair can't go from “${statusLabel(job.status)}” to “${statusLabel(input.to)}”. Ask an admin to correct it.`, { rule: "INVALID_TRANSITION", expose: true });
    }
    const label = statusLabel(next.status);
    const deviceLabel = `${job.laptop.brand} ${job.laptop.model}`.trim();
    if (actor.role !== "admin") {
      notifyInApp(tx, {
        recipientRole: "admin",
        title: `Repair ${job.code}: ${label}`,
        body: `${actor.name} updated ${deviceLabel}`,
        link: `/admin/services/${job.id}`,
      });
    }
    if (job.assignedTechnicianId && job.assignedTechnicianId !== actor.uid) {
      notifyInApp(tx, {
        recipientUid: job.assignedTechnicianId,
        title: `Repair ${job.code}: ${label}`,
        body: `${deviceLabel} status updated by ${actor.name}`,
        link: `/staff/job-details/${job.id}`,
      });
    }
    if (dealerUid && dealerUid !== actor.uid && job.source.refId) {
      notifyInApp(tx, {
        recipientUid: dealerUid,
        title: `Repair ${job.code}: ${label}`,
        body: `${deviceLabel} is now ${label.toLowerCase()}`,
        link: `/dealer/submissions/${job.source.refId}`,
      });
    }
    writeAudit(tx, { action: "service.status", actor, targetType: "serviceJob", targetId: job.id, summary: `${job.repairId ?? job.code}: ${job.status} → ${next.status}`, reason: input.overrideReason ?? null, requestId: ctx.requestId });
    return { serviceId: job.id, status: next.status };
  });
}

/** Readable status name for history entries, e.g. READY_FOR_COLLECTION → "Ready for collection". */
function statusLabel(s: ServiceStatus): string {
  const t = s.toLowerCase().replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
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


/** Uploaded media: an object path under the expected folder, or an HTTPS URL returned by the configured media provider. */
export function isAllowedAttachment(value: string, legacyPrefix: string): boolean {
  // Private uploads (customer/service photos) are stored as "/api/media/<object path>".
  if (value.startsWith("/api/media/")) {
    const path = value.slice("/api/media/".length);
    return !path.includes("..") && path.startsWith(legacyPrefix);
  }
  return value.startsWith(legacyPrefix) || (/^https:\/\//i.test(value) && isSafeMediaReference(value));
}

const ETA_LOCKED_STATUSES: readonly ServiceStatus[] = ["DELIVERED", "WARRANTY_ACTIVE", "CLOSED", "CANCELLED"];

/** Set, update or clear the optional Estimated Delivery Date (ETA) on an active service job. */
export async function updateEstimatedDelivery(ctx: CommandContext, input: z.output<typeof updateEstimatedDeliverySchema>) {
  requirePermission(ctx, "services.update");
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref, job } = await loadJob(tx, ctx, input.serviceId);
    if (ETA_LOCKED_STATUSES.includes(job.status)) {
      throw new AppError("INVALID_TRANSITION", "Estimated delivery date cannot be updated for a completed or cancelled repair.", { rule: "INVALID_TRANSITION" });
    }
    const today = businessDateKey();
    if (input.estimatedDeliveryDate !== null) {
      if (input.estimatedDeliveryDate < today) {
        throw new AppError("BUSINESS_RULE", "Estimated delivery date cannot be in the past.", {
          rule: "DATE_IN_PAST",
          fieldErrors: { estimatedDeliveryDate: ["validation.dateInPast"] },
        });
      }
      if (input.estimatedDeliveryDate > addDaysKey(today, 180)) {
        throw new AppError("BUSINESS_RULE", "Estimated delivery date must be within 180 days.", {
          rule: "DATE_TOO_FAR",
          fieldErrors: { estimatedDeliveryDate: ["validation.invalidDate"] },
        });
      }
    }

    const prevDateKey = job.estimatedDeliveryAt ? businessDateKey(job.estimatedDeliveryAt.toDate()) : null;
    const nextTimestamp = input.estimatedDeliveryDate ? Timestamp.fromDate(istInstant(input.estimatedDeliveryDate, "18:00")) : null;
    if (prevDateKey === input.estimatedDeliveryDate) {
      return {
        serviceId: job.id,
        estimatedDeliveryAt: nextTimestamp ? nextTimestamp.toDate().toISOString() : null,
        changed: false,
      };
    }

    tx.update(ref, {
      estimatedDeliveryAt: nextTimestamp,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    });
    const timelineMsg = input.estimatedDeliveryDate
      ? `Estimated delivery date updated to ${input.estimatedDeliveryDate}`
      : "Estimated delivery date cleared pending further update";
    addTimeline(tx, job, {
      type: "eta",
      message: timelineMsg,
      visibility: "customer",
      actor,
    });
    writeAudit(tx, {
      action: "service.eta_update",
      actor,
      targetType: "serviceJob",
      targetId: job.id,
      summary: input.estimatedDeliveryDate
        ? `${job.code} ETA: ${prevDateKey ?? "none"} → ${input.estimatedDeliveryDate}`
        : `${job.code} ETA cleared (was ${prevDateKey ?? "none"})`,
      before: { estimatedDeliveryDate: prevDateKey },
      after: { estimatedDeliveryDate: input.estimatedDeliveryDate },
      reason: input.reason ?? null,
      requestId: ctx.requestId,
    });
    return {
      serviceId: job.id,
      estimatedDeliveryAt: nextTimestamp ? nextTimestamp.toDate().toISOString() : null,
      changed: true,
    };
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
export const DEFAULT_APPROVAL_TOKEN_TTL_HOURS = 72;

/** Approval links expire after the TTL or at the end of the estimate's validity day (IST), whichever is first. */
export function computeApprovalTokenExpiry(validUntil: string, ttlHours = DEFAULT_APPROVAL_TOKEN_TTL_HOURS, now = new Date()): Timestamp {
  const ttlMs = now.getTime() + ttlHours * 3600_000;
  const validEndMs = istInstant(validUntil, "23:59").getTime() + 59_000;
  const expMs = Math.min(ttlMs, validEndMs);
  if (expMs <= now.getTime()) {
    throw new AppError("BUSINESS_RULE", "This estimate validity date has already expired.", { rule: "ESTIMATE_EXPIRED" });
  }
  return Timestamp.fromMillis(expMs);
}

export async function publishEstimate(ctx: CommandContext, input: z.output<typeof publishEstimateSchema>) {
  requirePermission(ctx, "estimates.create");
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const settings = await getSettings(tx);
    const { ref, job: loaded } = await loadJob(tx, ctx, input.serviceId);
    let job = loaded;
    if (!ESTIMATE_FROM.includes(job.status)) throw new AppError("INVALID_TRANSITION", "An estimate cannot be published at this stage.", { rule: "INVALID_TRANSITION" });
    if (input.validUntil < businessDateKey()) {
      throw new AppError("BUSINESS_RULE", "Estimate validity date cannot be in the past.", {
        rule: "DATE_IN_PAST",
        fieldErrors: { validUntil: ["validation.dateInPast"] },
      });
    }
    const prevSnap = job.currentEstimateId ? await tx.get(db().collection(COLLECTIONS.estimates).doc(job.currentEstimateId)) : null;
    const prev = prevSnap?.exists ? (prevSnap.data() as EstimateDoc) : null;
    const prevTokenRef = prev?.activeApprovalTokenHash
      ? db().collection(COLLECTIONS.estimateApprovalTokens).doc(prev.activeApprovalTokenHash)
      : null;
    const prevTokenSnap = prevTokenRef ? await tx.get(prevTokenRef) : null;
    const number = await reserveNumber(tx, "estimate", settings.numbering.estimate);
    let totals;
    try {
      totals = calculateEstimate(input.lines, input.discountPaise, settings.tax.gstRateBps);
    } catch (e) {
      throw new AppError("VALIDATION_FAILED", (e as Error).message);
    }
    const version = (prev?.version ?? 0) + 1;

    // Issue a separate cryptographically secure, hashed, expiring, single-use approval token for customer jobs.
    let approvalToken: string | null = null;
    let approvalPath: string | null = null;
    let tokenHash: string | null = null;
    let tokenExpiresAt: Timestamp | null = null;
    const repairId = job.repairId ?? job.code;
    if (!job.dealerId) {
      approvalToken = randomToken(32);
      tokenHash = sha256(approvalToken);
      tokenExpiresAt = computeApprovalTokenExpiry(input.validUntil, DEFAULT_APPROVAL_TOKEN_TTL_HOURS);
      approvalPath = trackingPathFor(repairId, approvalToken);
    }

    // ---- writes ----
    number.commit();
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
      activeApprovalTokenHash: tokenHash,
      approvalTokenExpiresAt: tokenExpiresAt,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
    });
    if (tokenHash && tokenExpiresAt) {
      const tokenDoc: Omit<EstimateApprovalTokenDoc, "createdAt" | "expiresAt"> & { createdAt: FieldValue; expiresAt: Timestamp } = {
        tokenHash,
        serviceId: job.id,
        repairId,
        estimateId: eRef.id,
        estimateCode: number.code,
        estimateVersion: version,
        customerId: job.customerId,
        status: "ACTIVE",
        expiresAt: tokenExpiresAt,
        usedAt: null,
        usedDecision: null,
        revokedAt: null,
        revokedReason: null,
        createdAt: FieldValue.serverTimestamp(),
        createdBy: actor.uid,
      };
      tx.create(db().collection(COLLECTIONS.estimateApprovalTokens).doc(tokenHash), tokenDoc);
    }
    if (prevTokenRef && prevTokenSnap?.exists && prevTokenSnap.get("status") === "ACTIVE") {
      tx.update(prevTokenRef, {
        status: "REVOKED",
        revokedAt: FieldValue.serverTimestamp(),
        revokedReason: "estimate_superseded",
      });
    }
    // History is preserved: the previous version is only marked SUPERSEDED, never overwritten.
    if (prev && (prev.status === "PUBLISHED" || prev.status === "APPROVED" || prev.status === "REJECTED")) {
      tx.update(db().collection(COLLECTIONS.estimates).doc(prev.id), {
        status: "SUPERSEDED",
        supersededBy: eRef.id,
        activeApprovalTokenHash: null,
        approvalTokenExpiresAt: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    tx.update(ref, { currentEstimateId: eRef.id, approvedEstimateId: null, approvedEstimateVersion: null, repairDeclined: false });
    job = { ...job, approvedEstimateId: null, repairDeclined: false };
    if (job.status !== "ESTIMATE_PREPARED") job = applyTransition(tx, ref, job, "ESTIMATE_PREPARED", { actor, message: `Estimate ${number.code} v${version} prepared`, notify: false });
    job = applyTransition(tx, ref, job, "AWAITING_CUSTOMER_APPROVAL", { actor, message: "Estimate sent for approval", notify: false });
    addTimeline(tx, job, { type: "estimate", message: `Estimate ${number.code} (v${version}) total ₹${(totals.totalPaise / 100).toFixed(2)}`, visibility: "customer", actor });
    writeAudit(tx, { action: "estimate.publish", actor, targetType: "estimate", targetId: eRef.id, summary: `${number.code} v${version} for ${job.code}`, after: totals, requestId: ctx.requestId });
    return {
      estimateId: eRef.id,
      code: number.code,
      version,
      totalPaise: totals.totalPaise,
      approvalToken,
      approvalPath,
      approvalTokenExpiresAt: tokenExpiresAt ? tokenExpiresAt.toDate().toISOString() : null,
    };
  });
}

/** Staff/admin issues (or re-issues) a single-use approval token for a published customer estimate. */
export async function issueEstimateApprovalToken(ctx: CommandContext, input: z.output<typeof issueEstimateApprovalTokenSchema>) {
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const eRef = db().collection(COLLECTIONS.estimates).doc(input.estimateId);
    const eSnap = await tx.get(eRef);
    if (!eSnap.exists) throw notFound("Estimate");
    const est = { ...(eSnap.data() as EstimateDoc), id: eSnap.id };
    const { job } = await loadJob(tx, ctx, est.serviceId);
    if (job.dealerId || est.dealerId) {
      throw new AppError("BUSINESS_RULE", "Dealer estimates are approved inside the dealer portal.", { rule: "DEALER_JOB" });
    }
    if (est.status !== "PUBLISHED" || job.currentEstimateId !== est.id || job.status !== "AWAITING_CUSTOMER_APPROVAL") {
      throw new AppError("CONFLICT", "Only the active published estimate awaiting approval can receive a new link.", { rule: "ESTIMATE_NOT_PENDING" });
    }
    if (est.validUntil < businessDateKey()) {
      throw new AppError("BUSINESS_RULE", "This estimate has expired. Publish a revised estimate instead.", { rule: "ESTIMATE_EXPIRED" });
    }
    const prevTokenRef = est.activeApprovalTokenHash
      ? db().collection(COLLECTIONS.estimateApprovalTokens).doc(est.activeApprovalTokenHash)
      : null;
    const prevTokenSnap = prevTokenRef ? await tx.get(prevTokenRef) : null;

    const approvalToken = randomToken(32);
    const tokenHash = sha256(approvalToken);
    const expiresAt = computeApprovalTokenExpiry(est.validUntil, input.ttlHours);
    const repairId = job.repairId ?? job.code;
    const approvalPath = trackingPathFor(repairId, approvalToken);

    if (prevTokenRef && prevTokenSnap?.exists && prevTokenSnap.get("status") === "ACTIVE") {
      tx.update(prevTokenRef, {
        status: "REVOKED",
        revokedAt: FieldValue.serverTimestamp(),
        revokedReason: "reissued",
      });
    }
    tx.create(db().collection(COLLECTIONS.estimateApprovalTokens).doc(tokenHash), {
      tokenHash,
      serviceId: job.id,
      repairId,
      estimateId: est.id,
      estimateCode: est.code,
      estimateVersion: est.version,
      customerId: job.customerId,
      status: "ACTIVE",
      expiresAt,
      usedAt: null,
      usedDecision: null,
      revokedAt: null,
      revokedReason: null,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
    });
    tx.update(eRef, {
      activeApprovalTokenHash: tokenHash,
      approvalTokenExpiresAt: expiresAt,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    });
    writeAudit(tx, {
      action: "estimate.approval_token_issued",
      actor,
      targetType: "estimate",
      targetId: est.id,
      summary: `Issued secure approval link for ${est.code} v${est.version}`,
      requestId: ctx.requestId,
    });
    return {
      estimateId: est.id,
      approvalToken,
      approvalPath,
      expiresAt: expiresAt.toDate().toISOString(),
    };
  });
}

/** Staff/admin revokes the active estimate approval link immediately. */
export async function revokeEstimateApprovalToken(ctx: CommandContext, input: z.output<typeof revokeEstimateApprovalTokenSchema>) {
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const eRef = db().collection(COLLECTIONS.estimates).doc(input.estimateId);
    const eSnap = await tx.get(eRef);
    if (!eSnap.exists) throw notFound("Estimate");
    const est = { ...(eSnap.data() as EstimateDoc), id: eSnap.id };
    await loadJob(tx, ctx, est.serviceId);
    const prevTokenRef = est.activeApprovalTokenHash
      ? db().collection(COLLECTIONS.estimateApprovalTokens).doc(est.activeApprovalTokenHash)
      : null;
    const prevTokenSnap = prevTokenRef ? await tx.get(prevTokenRef) : null;
    const hadActive = !!(prevTokenRef && prevTokenSnap?.exists && prevTokenSnap.get("status") === "ACTIVE");
    if (hadActive && prevTokenRef) {
      tx.update(prevTokenRef, {
        status: "REVOKED",
        revokedAt: FieldValue.serverTimestamp(),
        revokedReason: input.reason ?? "revoked_by_staff",
      });
    }
    tx.update(eRef, {
      activeApprovalTokenHash: null,
      approvalTokenExpiresAt: null,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    });
    writeAudit(tx, {
      action: "estimate.approval_token_revoked",
      actor,
      targetType: "estimate",
      targetId: est.id,
      summary: `Revoked approval link for ${est.code} v${est.version}`,
      reason: input.reason ?? null,
      requestId: ctx.requestId,
    });
    return { estimateId: est.id, revoked: hadActive };
  });
}

/** Shared transactional write path for estimate approval/rejection (used by authenticated & token-verified flows). */
export function applyEstimateDecisionInTx(
  tx: Transaction,
  params: {
    eRef: DocumentReference;
    est: EstimateDoc;
    jobRef: DocumentReference;
    job: ServiceJobDoc;
    decision: "approve" | "reject";
    version: number;
    note?: string;
    channel: "portal" | "in_person" | "phone" | "whatsapp";
    actor: Actor;
    businessName?: string;
    requestId?: string;
  },
) {
  const { eRef, est, jobRef, decision: decisionKind, version, note, channel, actor, businessName, requestId } = params;
  let { job } = params;
  if (est.status !== "PUBLISHED" || job.currentEstimateId !== est.id) {
    throw new AppError("CONFLICT", "This estimate is no longer awaiting a decision.", { rule: "ESTIMATE_NOT_PENDING" });
  }
  if (est.version !== version) {
    throw new AppError("CONFLICT", "The estimate was revised. Please review the latest version.", { rule: "VERSION_MISMATCH" });
  }
  if (est.validUntil < businessDateKey()) {
    throw new AppError("BUSINESS_RULE", "This estimate has expired. Ask the service center for a new one.", { rule: "ESTIMATE_EXPIRED" });
  }
  if (job.status !== "AWAITING_CUSTOMER_APPROVAL") {
    throw new AppError("INVALID_TRANSITION", "The service is not awaiting approval.", { rule: "INVALID_TRANSITION" });
  }

  const decision = { decision: decisionKind, by: actor, at: FieldValue.serverTimestamp(), channel, note: note ?? null };
  const approve = decisionKind === "approve";
  tx.update(eRef, {
    status: approve ? "APPROVED" : "REJECTED",
    decision,
    activeApprovalTokenHash: null,
    approvalTokenExpiresAt: null,
    updatedAt: FieldValue.serverTimestamp(),
  });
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
    decision: decisionKind,
    channel,
    note: note ?? null,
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
    job = applyTransition(tx, jobRef, { ...job, repairDeclined: true }, "REJECTED", {
      actor,
      message: `Estimate v${est.version} rejected${note ? `: ${note}` : ""}`,
      businessName,
    });
  }
  addTimeline(tx, job, { type: "approval", message: `${approve ? "Approved" : "Rejected"} ${est.code} v${est.version}`, visibility: "customer", actor });
  notifyInApp(tx, { recipientRole: "admin", title: `Estimate ${approve ? "approved" : "rejected"} · ${job.code}`, body: `${est.code} v${est.version}`, link: `/admin/services?id=${job.id}` });
  if (job.assignedTechnicianId) {
    notifyInApp(tx, { recipientUid: job.assignedTechnicianId, title: `Estimate ${approve ? "approved" : "rejected"} · ${job.code}`, body: `${est.code} v${est.version}`, link: `/staff/job-details/${job.id}` });
  }
  writeAudit(tx, { action: `estimate.${decisionKind}`, actor, targetType: "estimate", targetId: est.id, summary: `${est.code} v${est.version} ${decisionKind} via ${channel}`, requestId });
  return { estimateId: est.id, decision: decisionKind, status: job.status };
}

/** Authenticated approval/rejection bound to the exact estimate version (dealer, staff/admin on customer's behalf, or signed-in customer). */
export async function recordCustomerApproval(ctx: CommandContext, input: z.output<typeof estimateDecisionSchema>) {
  const caller = ctx.caller;
  if (!caller) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const settings = await getSettings(tx);
    const eRef = db().collection(COLLECTIONS.estimates).doc(input.estimateId);
    const eSnap = await tx.get(eRef);
    if (!eSnap.exists) throw notFound("Estimate");
    const est = { ...(eSnap.data() as EstimateDoc), id: eSnap.id };
    // Ownership: the customer, the owning dealer, or staff/admin with estimates.approve on their behalf.
    if (caller.role === "customer") {
      if (est.customerId !== caller.customerId || input.channel !== "portal") throw notFound("Estimate");
    } else if (caller.role === "dealer") {
      if (!est.dealerId || est.dealerId !== caller.dealerId || input.channel !== "portal") throw notFound("Estimate");
      const dealerSnap = await tx.get(db().collection(COLLECTIONS.dealerProfiles).doc(caller.dealerId));
      if (!dealerSnap.exists || dealerSnap.get("status") !== "active") throw forbidden("Your dealer account is not active.");
    } else {
      requirePermission(ctx, "estimates.approve");
      if (input.channel === "portal") throw new AppError("VALIDATION_FAILED", "Record how the customer gave their decision (in person, phone or WhatsApp).");
    }
    const jobRef = serviceRef(est.serviceId);
    const jSnap = await tx.get(jobRef);
    if (!jSnap.exists) throw notFound("Service job");
    const job = { ...(jSnap.data() as ServiceJobDoc), id: jSnap.id };
    const activeTokenRef = est.activeApprovalTokenHash
      ? db().collection(COLLECTIONS.estimateApprovalTokens).doc(est.activeApprovalTokenHash)
      : null;
    const activeTokenSnap = activeTokenRef ? await tx.get(activeTokenRef) : null;

    if (activeTokenRef && activeTokenSnap?.exists && activeTokenSnap.get("status") === "ACTIVE") {
      tx.update(activeTokenRef, {
        status: "REVOKED",
        revokedAt: FieldValue.serverTimestamp(),
        revokedReason: `decided_via_${input.channel}`,
      });
    }
    return applyEstimateDecisionInTx(tx, {
      eRef,
      est,
      jobRef,
      job,
      decision: input.decision,
      version: input.version,
      note: input.note,
      channel: input.channel,
      actor,
      businessName: settings.profile?.businessName,
      requestId: ctx.requestId,
    });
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
    addTimeline(tx, job, { type: "repair_update", message: input.message, visibility: input.visibility, attachments: input.attachments, actor });
    if (input.markCompleted) {
      if (job.status !== "REPAIR_IN_PROGRESS") job = applyTransition(tx, ref, job, "REPAIR_IN_PROGRESS", { actor, message: "Repair resumed", notify: false });
      job = applyTransition(tx, ref, job, "REPAIR_COMPLETED", { actor, message: "Repair completed", businessName: settings.profile?.businessName });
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

/** Handover. Never blocked by payment entry: payments are recorded afterwards on the Payments page. */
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


/**
 * "Update status" with the four customer-facing statuses (Received / Estimation / Repaired /
 * Delivered), for admin and staff alike. Moves the repair to the matching internal status,
 * recording every step in between (time + staff) in the history. Choosing the current status
 * changes nothing, so no duplicate update or message. Going back is admin-only (audited).
 * Delivering with money still due needs an admin reason.
 */
export async function setCustomerStatus(ctx: CommandContext, input: z.output<typeof setCustomerStatusSchema>) {
  requirePermission(ctx, "services.update");
  const isAdmin = ctx.caller!.role === "admin";
  if (input.overrideReason && !isAdmin) throw forbidden("Only an admin can deliver with money still due.");
  const actor = actorOf(ctx);
  const settings = await getSettings();
  const target = CUSTOMER_STATUS_TARGET[input.status];
  const label = CUSTOMER_STATUS_LABEL[input.status];
  return db().runTransaction(async (tx) => {
    const { ref, job } = await loadJob(tx, ctx, input.serviceId);
    if (job.deleted) throw new AppError("NOT_FOUND", "This repair was deleted.", { expose: true });
    const fromStep = job.status === "ON_HOLD" ? null : customerStepOf(job.status);
    if (fromStep === input.status && !(input.status === "estimation" && input.estimatedAmountPaise != null && input.estimatedAmountPaise !== job.estimatedAmountPaise)) {
      return { serviceId: job.id, status: job.status, customerStatus: input.status, changed: false };
    }
    if (input.status === "delivered") {
      const due = (job.finance?.chargesTotalPaise ?? 0) - (job.finance?.netPaidPaise ?? 0);
      if (due > 0 && !input.overrideReason) {
        throw new AppError("BUSINESS_RULE", `₹${(due / 100).toLocaleString("en-IN")} is still due. Record the payment first${isAdmin ? ", or enter a reason to deliver anyway" : ", or ask an admin"}.`, { rule: "BALANCE_DUE", expose: true, fieldErrors: { overrideReason: ["Reason needed: money is still due"] } });
      }
    }
    const order = CUSTOMER_STATUSES.indexOf(input.status);
    const backwards = fromStep !== null && order < CUSTOMER_STATUSES.indexOf(fromStep);
    if (backwards && !isAdmin) {
      throw new AppError("INVALID_TRANSITION", `This repair is already “${CUSTOMER_STATUS_LABEL[fromStep!]}”. Only an admin can move it back to “${label}”.`, { rule: "INVALID_TRANSITION", expose: true });
    }
    const patch: Record<string, unknown> = {};
    if (input.status === "estimation" && input.estimatedAmountPaise != null) patch.estimatedAmountPaise = input.estimatedAmountPaise;
    if (input.status === "delivered") patch.deliveredAt = FieldValue.serverTimestamp();
    let next: ServiceJobDoc = job;
    if (fromStep !== input.status) {
      const plan = backwards ? ({ kind: "correction" } as const) : planStatusChange(job.status, target, true, job.holdFromStatus ?? null);
      if (plan.kind === "walk" && plan.path.length) {
        next = walkJobPath(tx, ref, job, plan.path, ctx, { label, note: input.note ?? null, visibility: "customer", overrideReason: input.overrideReason ?? `Status set to ${label} by ${actor.name}`, allowSkip: true });
        if (Object.keys(patch).length) tx.update(ref, patch);
      } else {
        next = applyTransition(tx, ref, job, target, { actor, message: input.note ? `${label} — ${input.note}` : label, visibility: "customer", overrideReason: input.overrideReason || `Status corrected to ${label} by ${actor.name}`, adminCorrection: true, patch, businessName: settings.profile?.businessName, requestId: ctx.requestId });
      }
      if (input.status === "delivered") {
        bumpDaily(tx, { servicesDelivered: 1 });
        bumpSummary(tx, { totals: { completedServices: inc(1) } });
      }
    } else if (Object.keys(patch).length) {
      tx.update(ref, { ...patch, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    }
    writeAudit(tx, { action: "service.customer_status", actor, targetType: "serviceJob", targetId: job.id, summary: `${job.repairId ?? job.code}: ${fromStep ?? job.status} → ${input.status}${backwards ? " (correction)" : ""}`, reason: input.overrideReason ?? null, requestId: ctx.requestId });
    return { serviceId: job.id, status: next.status, customerStatus: input.status, changed: true };
  });
}
