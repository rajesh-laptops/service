import { COLLECTIONS } from "@lsc/constants";
import { COLLECTION_STATUSES } from "@lsc/business-rules";
import type { EstimateDoc, PaymentDoc, ServiceJobDoc, TimelineEvent, VerifiedTrackingResult } from "@lsc/shared-types";
import { contactRequestSchema, verifiedDecisionSchema, verifiedTrackSchema, z } from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { actorOf, type CommandContext } from "../context";
import { deterministicId } from "../crypto";
import { AppError } from "../errors";
import { db } from "../firebase";
import { notifyInApp } from "../notifications/outbox";
import { enforceRateLimit } from "../ratelimit";
import { writeAudit, writeSecurityEvent } from "../audit";
import { recordCustomerApproval } from "./services";

/** A customer verified by Google sign-in (Gmail). The email comes from the verified ID token. */
export interface EmailIdentity {
  uid: string;
  email: string;
}

const iso = (t: { toDate(): Date } | null | undefined) => (t ? t.toDate().toISOString() : null);

/** Loads the job for a Service ID and proves the verified phone owns it. Same error for every mismatch. */
async function ownedJob(serviceCode: string, who: EmailIdentity): Promise<ServiceJobDoc & { id: string }> {
  const snap = await db().collection(COLLECTIONS.serviceJobs).where("code", "==", serviceCode).limit(1).get();
  const doc = snap.docs[0];
  const job = doc ? ({ ...(doc.data() as ServiceJobDoc), id: doc.id }) : undefined;
  // Dealer jobs are handled through the dealer, never by the end customer directly.
  if (!job || !job.customerEmail || job.customerEmail.toLowerCase() !== who.email || job.dealerId) {
    await writeSecurityEvent("tracking_denied", { uid: who.uid, serviceCode });
    throw new AppError("NOT_FOUND", "No repair matches this Service ID and Google account.");
  }
  return job;
}

/**
 * Customer repair tracking. Requires a Firebase phone-OTP token for the mobile number registered on
 * the job — the phone number is taken from the verified token, never from user input.
 */
export async function getVerifiedService(ctx: CommandContext, input: z.output<typeof verifiedTrackSchema>, who: EmailIdentity): Promise<VerifiedTrackingResult> {
  await enforceRateLimit("track:uid", who.uid, 30, 600);
  await enforceRateLimit("track:ip", ctx.ip ?? "unknown", 60, 600);
  const job = await ownedJob(input.serviceCode, who);
  const c = db();
  const [timeline, estimates, payments, invoice] = await Promise.all([
    c.collection(COLLECTIONS.serviceJobs).doc(job.id).collection(COLLECTIONS.serviceTimeline).where("visibility", "==", "customer").orderBy("at", "asc").limit(200).get(),
    c.collection(COLLECTIONS.estimates).where("serviceId", "==", job.id).orderBy("version", "desc").limit(20).get(),
    c.collection(COLLECTIONS.payments).where("serviceId", "==", job.id).orderBy("createdAt", "asc").limit(100).get(),
    job.finance.invoiceId ? c.collection(COLLECTIONS.invoices).doc(job.finance.invoiceId).get() : Promise.resolve(null),
  ]);
  return {
    serviceId: job.id,
    serviceCode: job.code,
    status: job.status,
    laptop: `${job.laptop.brand} ${job.laptop.model}`,
    problem: job.problemDescription,
    receivedAt: iso(job.receivedAt),
    lastUpdatedAt: iso(job.lastStatusAt) ?? iso(job.updatedAt) ?? new Date().toISOString(),
    readyForCollection: COLLECTION_STATUSES.includes(job.status),
    timeline: timeline.docs.map((d) => {
      const e = d.data() as TimelineEvent;
      return { type: e.type, message: e.message, toStatus: e.toStatus ?? null, at: iso(e.at) };
    }),
    estimates: estimates.docs.map((d) => {
      const e = d.data() as EstimateDoc;
      return {
        id: d.id, code: e.code, version: e.version, status: e.status, lines: e.lines,
        subtotalPaise: e.subtotalPaise, discountPaise: e.discountPaise, taxPaise: e.taxPaise, taxRateBps: e.taxRateBps, totalPaise: e.totalPaise, validUntil: e.validUntil,
        awaitingDecision: e.status === "PUBLISHED" && job.currentEstimateId === d.id && job.status === "AWAITING_CUSTOMER_APPROVAL",
      };
    }),
    payments: payments.docs.map((d) => {
      const p = d.data() as PaymentDoc;
      return { code: p.code, type: p.type, method: p.method, amountPaise: p.amountPaise, at: iso(p.createdAt) };
    }),
    finance: { chargesTotalPaise: job.finance.chargesTotalPaise, netPaidPaise: job.finance.netPaidPaise, balancePaise: Math.max(0, job.finance.chargesTotalPaise - job.finance.netPaidPaise) },
    invoice: invoice?.exists ? { id: invoice.id, code: invoice.get("code") as string } : null,
    warrantyUntil: iso(job.warranty?.until ?? null),
  };
}

/** Customer approves or rejects the exact estimate version after OTP verification. */
export async function decideEstimateVerified(ctx: CommandContext, input: z.output<typeof verifiedDecisionSchema>, who: EmailIdentity) {
  await enforceRateLimit("decide:uid", who.uid, 10, 600);
  const job = await ownedJob(input.serviceCode, who);
  const est = await db().collection(COLLECTIONS.estimates).doc(input.estimateId).get();
  if (!est.exists || est.get("serviceId") !== job.id) throw new AppError("NOT_FOUND", "Estimate not found.");
  return recordCustomerApproval(ctx, { estimateId: input.estimateId, version: input.version, decision: input.decision, note: input.note, channel: "portal" }, who);
}

/** Invoice access for an OTP-verified customer (used by the invoice download route). */
export async function assertInvoiceOwnedByEmail(invoiceId: string, who: EmailIdentity): Promise<void> {
  const inv = await db().collection(COLLECTIONS.invoices).doc(invoiceId).get();
  if (!inv.exists) throw new AppError("NOT_FOUND", "Invoice not found.");
  const job = await db().collection(COLLECTIONS.serviceJobs).doc(inv.get("serviceId") as string).get();
  if (!job.exists || String(job.get("customerEmail") ?? "").toLowerCase() !== who.email || job.get("dealerId")) throw new AppError("NOT_FOUND", "Invoice not found.");
}

export async function submitContactRequest(ctx: CommandContext, input: z.output<typeof contactRequestSchema>) {
  await enforceRateLimit("contact:ip", ctx.ip ?? "unknown", 5, 3600);
  const ref = db().collection("contactRequests").doc(deterministicId("contact", input.phone, input.clientRequestId));
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) return;
    tx.create(ref, { id: ref.id, name: input.name, phone: input.phone, message: input.message, status: "new", createdAt: FieldValue.serverTimestamp() });
    notifyInApp(tx, { recipientRole: "admin", title: `Contact request from ${input.name}`, body: input.message.slice(0, 140), link: "/admin/enquiries" });
  });
  return { received: true };
}

export const updateEnquirySchema = z.object({
  enquiryId: z.string().regex(/^[A-Za-z0-9_-]{6,128}$/),
  status: z.enum(["new", "contacted", "converted", "closed"]),
  note: z.string().trim().max(500).optional(),
});

/** Staff follow-up on a website enquiry; every change is audited. */
export async function updateEnquiry(ctx: CommandContext, input: z.output<typeof updateEnquirySchema>) {
  const ref = db().collection("contactRequests").doc(input.enquiryId);
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new AppError("NOT_FOUND", "Enquiry not found.");
    tx.update(ref, { status: input.status, handledBy: actor, handledAt: FieldValue.serverTimestamp(), ...(input.note ? { note: input.note } : {}), updatedAt: FieldValue.serverTimestamp() });
    writeAudit(tx, { action: "enquiry.update", actor, targetType: "enquiry", targetId: input.enquiryId, summary: `${snap.get("name")} → ${input.status}`, requestId: ctx.requestId });
    return { enquiryId: input.enquiryId, status: input.status };
  });
}
