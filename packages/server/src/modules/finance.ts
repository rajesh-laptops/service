import { can, netPaid, paymentStatusFor, validatePayment, validateRefund } from "@lsc/business-rules";
import { APP_NAME, COLLECTIONS, type PaymentMethod, type PaymentType } from "@lsc/constants";
import type { BusinessSettingsDoc, DiagnosisDoc, EstimateDoc, InvoiceDoc, PaymentDoc, ServiceJobDoc } from "@lsc/shared-types";
import { createPaymentSchema, generateInvoiceSchema, refundSchema, reversalSchema, type z } from "@lsc/validation";
import { FieldValue, Timestamp, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { bumpDaily, bumpSummary, inc } from "../aggregates";
import { writeAudit } from "../audit";
import { actorOf, type Caller, type CommandContext } from "../context";
import { deterministicId } from "../crypto";
import { assertRule, AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { reserveNumber } from "../ids";
import { enqueueNotification } from "../notifications/outbox";
import { renderInvoicePdf } from "../pdf/invoice";
import { getSettings } from "../settings";
import { addTimeline, serviceRef } from "../timeline";
import { isActiveDealerWithPermission } from "./dealers";
import { applyTransition, notificationVars } from "./services";

function requireFinance(ctx: CommandContext, permission: "payments.create" | "payments.refund" | "invoices.create") {
  const c = ctx.caller!;
  if (c.role === "admin") return;
  if (c.role !== "staff" || !c.permissions.includes(permission)) throw forbidden();
}

async function loadJobForFinance(tx: Transaction, serviceId: string) {
  const ref = serviceRef(serviceId);
  const snap = await tx.get(ref);
  if (!snap.exists) throw notFound("Service job");
  return { ref, job: { ...(snap.data() as ServiceJobDoc), id: snap.id } };
}

function writePayment(
  tx: Transaction,
  ref: DocumentReference,
  code: string,
  job: ServiceJobDoc,
  p: { type: PaymentType; amountPaise: number; method: PaymentMethod; reference?: string | null; notes?: string | null; reversesPaymentId?: string | null },
  actor: ReturnType<typeof actorOf>,
) {
  tx.create(ref, {
    id: ref.id,
    code,
    serviceId: job.id,
    serviceCode: job.code,
    customerId: job.customerId,
    dealerId: job.dealerId,
    type: p.type,
    amountPaise: p.amountPaise,
    currency: "INR",
    method: p.method,
    reference: p.reference ?? null,
    notes: p.notes ?? null,
    status: "COMPLETED",
    reversesPaymentId: p.reversesPaymentId ?? null,
    reversed: false,
    receivedBy: actor,
    createdAt: FieldValue.serverTimestamp(),
  });
}

/** Apply a net-paid change to the job, customer, counters and (if in collection phase) the status. */
function applyNetPaid(tx: Transaction, ref: DocumentReference, job: ServiceJobDoc, delta: number, actor: ReturnType<typeof actorOf>, settings: BusinessSettingsDoc) {
  const netPaid = job.finance.netPaidPaise + delta;
  tx.update(ref, { "finance.netPaidPaise": netPaid, updatedAt: FieldValue.serverTimestamp() });
  tx.update(db().collection(COLLECTIONS.customerProfiles).doc(job.customerId), { "stats.totalPaidPaise": inc(delta) });
  if (!job.dealerId) bumpSummary(tx, { outstandingPaise: inc(-delta) });
  let next = { ...job, finance: { ...job.finance, netPaidPaise: netPaid } };
  const target = paymentStatusFor(job.status, job.finance.chargesTotalPaise, netPaid);
  if (target !== job.status) next = applyTransition(tx, ref, next, target, { actor, message: `Payment status: ${target.replace(/_/g, " ").toLowerCase()}`, notify: false, businessName: settings.profile?.businessName });
  return next;
}

export async function createPayment(ctx: CommandContext, input: z.output<typeof createPaymentSchema>) {
  requireFinance(ctx, "payments.create");
  const actor = actorOf(ctx);
  const payRef = db().collection(COLLECTIONS.payments).doc(deterministicId("payment", input.serviceId, input.clientRequestId));
  return db().runTransaction(async (tx) => {
    const existing = await tx.get(payRef);
    if (existing.exists) return { paymentId: payRef.id, code: existing.get("code") as string, duplicate: true };
    const settings = await getSettings(tx);
    const { ref, job } = await loadJobForFinance(tx, input.serviceId);
    if (job.dealerId) throw new AppError("BUSINESS_RULE", "Dealer jobs are billed to the dealer ledger.", { rule: "DEALER_JOB" });
    if (!settings.payments.methods.includes(input.method)) throw new AppError("BUSINESS_RULE", "This payment method is disabled.", { rule: "METHOD_DISABLED" });
    if (job.finance.chargesTotalPaise <= 0 && !settings.payments.allowAdvance) throw new AppError("BUSINESS_RULE", "There are no approved charges to pay yet.", { rule: "NO_CHARGES" });
    // After handover, record the amount actually received (it may differ from the estimate).
    const delivered = ["DELIVERED", "WARRANTY_ACTIVE", "CLOSED"].includes(job.status);
    assertRule(validatePayment(input.amountPaise, job.finance.chargesTotalPaise, job.finance.netPaidPaise, settings.payments.allowAdvance || delivered));
    const number = await reserveNumber(tx, "payment", settings.numbering.payment);

    number.commit();
    writePayment(tx, payRef, number.code, job, { type: "PAYMENT", ...input }, actor);
    const next = applyNetPaid(tx, ref, job, input.amountPaise, actor, settings);
    bumpDaily(tx, { collectedPaise: input.amountPaise, payments: 1 });
    addTimeline(tx, next, { type: "payment", message: `Payment received: ₹${(input.amountPaise / 100).toFixed(2)} (${input.method})`, visibility: "customer", actor });
    enqueueNotification(tx, {
      dedupeKey: `payment_received:${payRef.id}`,
      event: "payment_received",
      recipientPhone: job.customerPhone,
      customerId: job.customerId,
      serviceId: job.id,
      locale: job.preferredLocale ?? "en",
      variables: notificationVars(job, { amount: (input.amountPaise / 100).toFixed(2), balance: (Math.max(0, job.finance.chargesTotalPaise - next.finance.netPaidPaise) / 100).toFixed(2), payment_code: number.code }, settings.profile?.businessName ?? APP_NAME),
    });
    writeAudit(tx, { action: "payment.create", actor, targetType: "payment", targetId: payRef.id, summary: `${number.code} ₹${(input.amountPaise / 100).toFixed(2)} for ${job.code}`, requestId: ctx.requestId });
    return { paymentId: payRef.id, code: number.code, duplicate: false, status: next.status };
  });
}

export async function recordRefund(ctx: CommandContext, input: z.output<typeof refundSchema>) {
  requireFinance(ctx, "payments.refund");
  const actor = actorOf(ctx);
  const payRef = db().collection(COLLECTIONS.payments).doc(deterministicId("refund", input.serviceId, input.clientRequestId));
  return db().runTransaction(async (tx) => {
    const existing = await tx.get(payRef);
    if (existing.exists) return { paymentId: payRef.id, code: existing.get("code") as string, duplicate: true };
    const settings = await getSettings(tx);
    const { ref, job } = await loadJobForFinance(tx, input.serviceId);
    assertRule(validateRefund(input.amountPaise, job.finance.netPaidPaise));
    const number = await reserveNumber(tx, "payment", settings.numbering.payment);
    number.commit();
    writePayment(tx, payRef, number.code, job, { type: "REFUND", amountPaise: input.amountPaise, method: input.method, reference: input.reference, notes: input.reason }, actor);
    const next = applyNetPaid(tx, ref, job, -input.amountPaise, actor, settings);
    bumpDaily(tx, { refundedPaise: input.amountPaise });
    addTimeline(tx, next, { type: "payment", message: `Refund issued: ₹${(input.amountPaise / 100).toFixed(2)}`, visibility: "customer", actor });
    writeAudit(tx, { action: "payment.refund", actor, targetType: "payment", targetId: payRef.id, summary: `${number.code} refund ₹${(input.amountPaise / 100).toFixed(2)} for ${job.code}`, reason: input.reason, requestId: ctx.requestId });
    return { paymentId: payRef.id, code: number.code, duplicate: false };
  });
}

/** Correct a mistaken payment with an audited reversal. Completed records are never deleted or edited. */
export async function createPaymentAdjustment(ctx: CommandContext, input: z.output<typeof reversalSchema>) {
  if (ctx.caller!.role !== "admin") throw forbidden("Only an admin can reverse payments.");
  const actor = actorOf(ctx);
  const revRef = db().collection(COLLECTIONS.payments).doc(deterministicId("reversal", input.paymentId, input.clientRequestId));
  return db().runTransaction(async (tx) => {
    const existing = await tx.get(revRef);
    if (existing.exists) return { paymentId: revRef.id, duplicate: true };
    const settings = await getSettings(tx);
    const origRef = db().collection(COLLECTIONS.payments).doc(input.paymentId);
    const origSnap = await tx.get(origRef);
    if (!origSnap.exists) throw notFound("Payment");
    const orig = origSnap.data() as PaymentDoc;
    if (orig.type !== "PAYMENT" || orig.status !== "COMPLETED") throw new AppError("BUSINESS_RULE", "Only completed payments can be reversed.", { rule: "NOT_REVERSIBLE" });
    if (orig.reversed) throw new AppError("CONFLICT", "This payment has already been reversed.", { rule: "ALREADY_REVERSED" });
    const { ref, job } = await loadJobForFinance(tx, orig.serviceId);
    assertRule(validateRefund(orig.amountPaise, job.finance.netPaidPaise));
    const number = await reserveNumber(tx, "payment", settings.numbering.payment);
    number.commit();
    writePayment(tx, revRef, number.code, job, { type: "REVERSAL", amountPaise: orig.amountPaise, method: orig.method, reference: orig.code, notes: input.reason, reversesPaymentId: orig.id }, actor);
    tx.update(origRef, { reversed: true, reversedBy: revRef.id });
    const next = applyNetPaid(tx, ref, job, -orig.amountPaise, actor, settings);
    bumpDaily(tx, { collectedPaise: -orig.amountPaise, payments: -1 }, orig.createdAt.toDate());
    addTimeline(tx, next, { type: "payment", message: `Payment ${orig.code} reversed: ${input.reason}`, visibility: "internal", actor });
    writeAudit(tx, { action: "payment.reverse", actor, targetType: "payment", targetId: orig.id, summary: `${orig.code} reversed by ${number.code}`, reason: input.reason, requestId: ctx.requestId });
    return { paymentId: revRef.id, code: number.code, duplicate: false };
  });
}

/* ================================ invoices ================================= */

export async function generateInvoice(ctx: CommandContext, input: z.output<typeof generateInvoiceSchema>) {
  requireFinance(ctx, "invoices.create");
  const actor = actorOf(ctx);
  const result = await db().runTransaction(async (tx) => {
    const settings = await getSettings(tx);
    const { ref, job } = await loadJobForFinance(tx, input.serviceId);
    if (job.finance.invoiceId) return { invoiceId: job.finance.invoiceId, code: job.finance.invoiceCode, duplicate: true };
    if (!job.approvedEstimateId) throw new AppError("BUSINESS_RULE", "An approved estimate is required before invoicing.", { rule: "NO_APPROVED_ESTIMATE" });
    const est = (await tx.get(db().collection(COLLECTIONS.estimates).doc(job.approvedEstimateId))).data() as EstimateDoc;
    const diag = job.latestDiagnosisId ? ((await tx.get(db().collection(COLLECTIONS.diagnoses).doc(job.latestDiagnosisId))).data() as DiagnosisDoc | undefined) : undefined;
    const payments = await tx.get(db().collection(COLLECTIONS.payments).where("serviceId", "==", job.id).limit(200));
    const number = await reserveNumber(tx, "invoice", settings.numbering.invoice);

    number.commit();
    const invRef = db().collection(COLLECTIONS.invoices).doc();
    const paymentRecords = payments.docs.map((d) => d.data() as PaymentDoc);
    const methods = [
      ...new Set(
        paymentRecords
          .filter((p) => p.type === "PAYMENT" && p.status === "COMPLETED" && !p.reversed)
          .map((p) => p.method),
      ),
    ];
    const total = job.dealerId && typeof job.dealerPricePaise === "number" ? job.dealerPricePaise : est.totalPaise;
    const paidPaise = paymentRecords.length > 0 ? Math.max(0, netPaid(paymentRecords)) : job.finance.netPaidPaise;
    const doc = {
      id: invRef.id,
      code: number.code,
      serviceId: job.id,
      serviceCode: job.code,
      customerId: job.customerId,
      dealerId: job.dealerId,
      customerName: job.customerName,
      customerPhone: job.customerPhone,
      laptop: job.laptop,
      diagnosisSummary: diag ? `${diag.rootCause} — ${diag.recommendedRepair}` : null,
      lines: est.lines,
      subtotalPaise: est.subtotalPaise,
      discountPaise: est.discountPaise,
      taxPaise: est.taxPaise,
      taxRateBps: est.taxRateBps,
      totalPaise: total,
      paidPaise,
      balancePaise: Math.max(0, total - paidPaise),
      paymentMethods: methods,
      warrantyDays: job.repairDeclined ? 0 : settings.warranty.defaultDays,
      notes: input.notes ?? null,
      pdfPath: null,
      business: settings.profile ?? { businessName: APP_NAME },
      terms: settings.invoiceTerms ?? settings.warranty.terms ?? null,
      issuedAt: Timestamp.now(),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
    };
    tx.create(invRef, doc);
    tx.update(ref, { "finance.invoiceId": invRef.id, "finance.invoiceCode": number.code, updatedAt: FieldValue.serverTimestamp() });
    addTimeline(tx, job, { type: "invoice", message: `Invoice ${number.code} generated`, visibility: "customer", actor });
    enqueueNotification(tx, {
      dedupeKey: `invoice_generated:${invRef.id}`,
      event: "invoice_generated",
      recipientPhone: job.customerPhone,
      customerId: job.customerId,
      serviceId: job.id,
      locale: job.preferredLocale ?? "en",
      variables: notificationVars(job, { invoice_code: number.code, amount: (total / 100).toFixed(2) }, settings.profile?.businessName ?? APP_NAME),
    });
    writeAudit(tx, { action: "invoice.generate", actor, targetType: "invoice", targetId: invRef.id, summary: `${number.code} for ${job.code}`, requestId: ctx.requestId });
    return { invoiceId: invRef.id, code: number.code, duplicate: false };
  });
  return result;
}

/** Deterministically render the invoice PDF from the stored immutable invoice snapshot (no external bucket required). */
export async function getInvoicePdf(invoiceId: string): Promise<{ bytes: Uint8Array; filename: string; invoice: InvoiceDoc }> {
  const snap = await db().collection(COLLECTIONS.invoices).doc(invoiceId).get();
  if (!snap.exists) throw notFound("Invoice");
  const invoice = snap.data() as InvoiceDoc & { business: Record<string, string>; terms: string | null };
  return { bytes: await renderInvoicePdf(invoice), filename: `${invoice.code}.pdf`, invoice };
}

/**
 * Authorize the caller against the stored invoice and live dealer profile BEFORE rendering PDF bytes.
 * Enforces `invoices.view` for admin/staff and both live active dealer status + `dealer.invoices.view` for dealers.
 */
export async function getAuthorizedInvoicePdf(
  invoiceId: string,
  caller: Caller,
): Promise<{ bytes: Uint8Array; filename: string; invoice: InvoiceDoc }> {
  const snap = await db().collection(COLLECTIONS.invoices).doc(invoiceId).get();
  if (!snap.exists) throw notFound("Invoice");
  const invoice = snap.data() as InvoiceDoc & { business: Record<string, string>; terms: string | null; dealerId?: string | null };
  let allowed = can(caller, "invoices.view");
  if (!allowed && caller.role === "dealer" && caller.dealerId && invoice.dealerId === caller.dealerId) {
    allowed = await isActiveDealerWithPermission(caller.dealerId, "dealer.invoices.view");
  }
  if (!allowed) throw notFound("Invoice");
  return { bytes: await renderInvoicePdf(invoice), filename: `${invoice.code}.pdf`, invoice };
}
