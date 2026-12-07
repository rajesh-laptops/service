import { COLLECTIONS } from "@lsc/constants";
import { problemLabel } from "@lsc/constants";
import { COLLECTION_STATUSES, extractCustomerFirstName, maskIdentifier } from "@lsc/business-rules";
import type { BookingDoc, EstimateApprovalTokenDoc, EstimateDoc, PublicRepairTrackingResult, ServiceJobDoc, TimelineEvent } from "@lsc/shared-types";
import { contactRequestSchema, repairIdDecisionSchema, trackRepairIdSchema, z } from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { actorOf, type CommandContext } from "../context";
import { deterministicId, sha256, trackingPathFor, verifyTrackingKey } from "../crypto";
import { AppError, isAppError } from "../errors";
import { db } from "../firebase";
import { notifyInApp } from "../notifications/outbox";
import { enforceRateLimit } from "../ratelimit";
import { getSettings } from "../settings";
import { serviceRef } from "../timeline";
import { writeAudit, writeSecurityEvent } from "../audit";
import { applyEstimateDecisionInTx } from "./services";

const iso = (t: { toDate(): Date } | null | undefined) => (t ? t.toDate().toISOString() : null);
const safeMaskedSerial = (sn: string | null | undefined) => {
  const trimmed = (sn ?? "").trim();
  if (!trimmed) return null;
  const masked = maskIdentifier(trimmed, 4);
  return masked || null;
};

/**
 * Customer repair tracking using only an unpredictable Repair ID (e.g. RLR-7K4M-9P2X).
 * - No OTP, no Gmail, no customer account required.
 * - Strictly rate-limited per IP and per Repair ID.
 * - Returns ONLY customer-safe fields: never exposes phone, email, address, full name, raw serial,
 *   internal notes, staff details, dealer jobs, approval tokens/hashes, or internal financial records.
 */
/**
 * Website tracking needs the Repair ID plus the registered mobile (last 4 digits or full number),
 * unless the visitor opened a signed link from WhatsApp / the booking confirmation.
 * A wrong number looks exactly like an unknown Repair ID, so it can't be used to probe records.
 */
function assertTrackingAccess(input: { repairId: string; phone?: string; k?: string }, customerPhone: string) {
  if (verifyTrackingKey(input.repairId, input.k)) return;
  const entered = input.phone ?? "";
  if (!entered) throw new AppError("VALIDATION_FAILED", "Enter the mobile number registered with this repair.", { rule: "PHONE_VERIFICATION_REQUIRED", fieldErrors: { phone: ["validation.required"] } });
  const registered = customerPhone.replace(/\D/g, "");
  const ok = entered.length === 4 ? registered.endsWith(entered) : registered.endsWith(entered.slice(-10));
  if (!ok) throw new AppError("NOT_FOUND", "No repair record matches this Repair ID.");
}

export async function trackByRepairId(ctx: CommandContext, input: z.output<typeof trackRepairIdSchema>): Promise<PublicRepairTrackingResult> {
  const ip = ctx.ip ?? "unknown";
  await enforceRateLimit("track:ip", ip, 20, 600);
  await enforceRateLimit("track:id", input.repairId, 15, 600);

  const c = db();
  const jobSnap = await c.collection(COLLECTIONS.serviceJobs).where("repairId", "==", input.repairId).limit(1).get();
  // A Repair ID changed by staff keeps working for links and messages already sent.
  const found = jobSnap.docs[0] ?? (await c.collection(COLLECTIONS.serviceJobs).where("previousRepairIds", "array-contains", input.repairId).limit(1).get()).docs[0];
  // Records an admin deleted (added by mistake) are not trackable.
  const jobDoc = found && !found.get("deleted") ? found : undefined;
  if (jobDoc) {
    const job = { ...(jobDoc.data() as ServiceJobDoc), id: jobDoc.id };
    if (job.dealerId) {
      await writeSecurityEvent("tracking_dealer_blocked", { ip, repairId: input.repairId });
      throw new AppError("NOT_FOUND", "No repair record matches this Repair ID.");
    }
    assertTrackingAccess(input, job.customerPhone);
    const [timeline, estimates, bookingSnap] = await Promise.all([
      c
        .collection(COLLECTIONS.serviceJobs)
        .doc(job.id)
        .collection(COLLECTIONS.serviceTimeline)
        .where("visibility", "==", "customer")
        .limit(100)
        .get(),
      c.collection(COLLECTIONS.estimates).where("serviceId", "==", job.id).limit(25).get(),
      job.source.type === "booking" && job.source.refId
        ? c.collection(COLLECTIONS.bookings).doc(job.source.refId).get()
        : Promise.resolve(null),
    ]);
    const bookingData = bookingSnap?.exists ? (bookingSnap.data() as BookingDoc) : null;
    const sortedTimeline = [...timeline.docs].sort((a, b) => {
      const at = (a.get("at") as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      const bt = (b.get("at") as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      return at - bt;
    });
    const sortedEstimates = [...estimates.docs]
      .sort((a, b) => Number(b.get("version") ?? 0) - Number(a.get("version") ?? 0))
      .slice(0, 10);
    return {
      kind: "service",
      repairId: job.repairId ?? input.repairId,
      referenceCode: job.code,
      customerFirstName: extractCustomerFirstName(job.customerName),
      status: job.status,
      laptop: `${job.laptop.brand} ${job.laptop.model}`,
      laptopBrand: job.laptop.brand,
      laptopModel: job.laptop.model,
      serialNumberMasked: safeMaskedSerial(job.laptop.serialNumber),
      problemCategory: job.problemCategory,
      problemDescription: job.problemDescription,
      problems: (job.problems ?? []).map(problemLabel),
      bookingDate: bookingData ? (iso(bookingData.createdAt) ?? bookingData.preferredDate) : iso(job.createdAt),
      preferredDate: bookingData?.preferredDate ?? null,
      preferredSlot: bookingData?.preferredSlot ?? null,
      receivedAt: iso(job.receivedAt),
      estimatedDeliveryAt: iso(job.estimatedDeliveryAt ?? null),
      lastUpdatedAt: iso(job.lastStatusAt) ?? iso(job.updatedAt) ?? new Date().toISOString(),
      readyForCollection: COLLECTION_STATUSES.includes(job.status),
      timeline: sortedTimeline
        .filter((d) => (d.data() as TimelineEvent).visibility === "customer")
        .map((d) => {
          const e = d.data() as TimelineEvent;
          return { type: e.type, message: e.message, toStatus: e.toStatus ?? null, at: iso(e.at) };
        }),
      estimates: sortedEstimates.map((d) => {
        const e = d.data() as EstimateDoc;
        return {
          id: d.id,
          code: e.code,
          version: e.version,
          status: e.status,
          lines: e.lines.map((l) => ({
            type: l.type,
            description: l.description,
            quantity: l.quantity,
            unitPricePaise: l.unitPricePaise,
          })),
          subtotalPaise: e.subtotalPaise,
          discountPaise: e.discountPaise,
          taxPaise: e.taxPaise,
          taxRateBps: e.taxRateBps,
          totalPaise: e.totalPaise,
          validUntil: e.validUntil,
          awaitingDecision: e.status === "PUBLISHED" && job.currentEstimateId === d.id && job.status === "AWAITING_CUSTOMER_APPROVAL",
          requiresApprovalToken: true,
        };
      }),
      warrantyUntil: iso(job.warranty?.until ?? null),
      warrantyDays: job.warranty?.days ?? null,
    };
  }

  // Fallback: check bookings that have not yet been converted to a service job.
  const bookingSnap = await c.collection(COLLECTIONS.bookings).where("repairId", "==", input.repairId).limit(1).get();
  const bookingDoc = bookingSnap.docs[0];
  if (bookingDoc) {
    const b = { ...(bookingDoc.data() as BookingDoc), id: bookingDoc.id };
    assertTrackingAccess(input, b.customerPhone);
    const events = await c
      .collection(COLLECTIONS.bookings)
      .doc(b.id)
      .collection("events")
      .where("internal", "==", false)
      .limit(50)
      .get();
    const sortedEvents = [...events.docs].sort((a, b) => {
      const at = (a.get("at") as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      const bt = (b.get("at") as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      return at - bt;
    });
    return {
      kind: "booking",
      repairId: b.repairId ?? input.repairId,
      referenceCode: b.code,
      customerFirstName: extractCustomerFirstName(b.customerName),
      status: b.status,
      laptop: `${b.laptop.brand} ${b.laptop.model}`,
      laptopBrand: b.laptop.brand,
      laptopModel: b.laptop.model,
      serialNumberMasked: safeMaskedSerial(b.laptop.serialNumber),
      problemCategory: b.problemCategory,
      problemDescription: b.description,
      bookingDate: iso(b.createdAt) ?? b.preferredDate,
      preferredDate: b.preferredDate,
      preferredSlot: b.preferredSlot,
      receivedAt: null,
      estimatedDeliveryAt: null,
      lastUpdatedAt: iso(b.updatedAt) ?? iso(b.createdAt) ?? new Date().toISOString(),
      readyForCollection: false,
      timeline: sortedEvents
        .filter((d) => d.get("internal") !== true)
        .map((d) => ({
          type: "status",
          message: (d.get("message") as string) ?? "",
          toStatus: (d.get("toStatus") as BookingDoc["status"] | null) ?? null,
          at: iso(d.get("at")),
        })),
      estimates: [],
      warrantyUntil: null,
      warrantyDays: null,
    };
  }

  await writeSecurityEvent("tracking_not_found", { ip, repairId: input.repairId });
  throw new AppError("NOT_FOUND", "No repair record matches this Repair ID.");
}

/**
 * Customer approves or rejects a published estimate using a separate cryptographically secure,
 * hashed, expiring, revocable, single-use approval token. Repair ID alone NEVER authorizes a decision.
 */
export async function decideEstimateByRepairId(ctx: CommandContext, input: z.output<typeof repairIdDecisionSchema>) {
  const ip = ctx.ip ?? "unknown";
  await enforceRateLimit("decide:ip", ip, 10, 600);
  await enforceRateLimit("decide:id", input.repairId, 6, 600);

  const tokenHash = sha256(input.approvalToken);
  const tokenRef = db().collection(COLLECTIONS.estimateApprovalTokens).doc(tokenHash);

  try {
    return await db().runTransaction(async (tx) => {
      const tokenSnap = await tx.get(tokenRef);
      if (!tokenSnap.exists) {
        throw new AppError("FORBIDDEN", "This estimate approval link is invalid. Please use the secure approval link sent to you.", {
          rule: "INVALID_APPROVAL_TOKEN",
        });
      }
      const tokenDoc = tokenSnap.data() as EstimateApprovalTokenDoc;
      if (tokenDoc.repairId !== input.repairId || tokenDoc.estimateId !== input.estimateId) {
        throw new AppError("FORBIDDEN", "This estimate approval link does not match this repair or estimate.", {
          rule: "INVALID_APPROVAL_TOKEN",
        });
      }
      if (tokenDoc.status === "USED") {
        throw new AppError("CONFLICT", "This approval link has already been used.", { rule: "TOKEN_ALREADY_USED" });
      }
      if (tokenDoc.status === "REVOKED") {
        throw new AppError("FORBIDDEN", "This approval link has been revoked. Please contact the service center for a new link.", {
          rule: "TOKEN_REVOKED",
        });
      }
      if (tokenDoc.status !== "ACTIVE") {
        throw new AppError("FORBIDDEN", "This estimate approval link is not active.", { rule: "INVALID_APPROVAL_TOKEN" });
      }
      if (tokenDoc.expiresAt.toMillis() <= Date.now()) {
        throw new AppError("BUSINESS_RULE", "This approval link has expired. Please contact the service center for a new link.", {
          rule: "TOKEN_EXPIRED",
        });
      }
      if (tokenDoc.estimateVersion !== input.version) {
        throw new AppError("CONFLICT", "The estimate was revised. Please use the latest approval link.", { rule: "VERSION_MISMATCH" });
      }

      const eRef = db().collection(COLLECTIONS.estimates).doc(tokenDoc.estimateId);
      const jobRef = serviceRef(tokenDoc.serviceId);
      const [eSnap, jSnap, settings] = await Promise.all([tx.get(eRef), tx.get(jobRef), getSettings(tx)]);
      if (!eSnap.exists || !jSnap.exists) throw new AppError("NOT_FOUND", "Estimate not found.");
      const est = { ...(eSnap.data() as EstimateDoc), id: eSnap.id };
      const job = { ...(jSnap.data() as ServiceJobDoc), id: jSnap.id };
      if (job.dealerId || est.dealerId || (job.repairId ?? job.code) !== input.repairId) {
        throw new AppError("NOT_FOUND", "No repair record matches this Repair ID.");
      }
      if (est.activeApprovalTokenHash !== tokenHash) {
        throw new AppError("FORBIDDEN", "This approval link is no longer active. Please request a fresh link.", {
          rule: "TOKEN_REVOKED",
        });
      }

      tx.update(tokenRef, {
        status: "USED",
        usedAt: FieldValue.serverTimestamp(),
        usedDecision: input.decision,
      });

      return applyEstimateDecisionInTx(tx, {
        eRef,
        est,
        jobRef,
        job,
        decision: input.decision,
        version: input.version,
        note: input.note,
        channel: "portal",
        actor: { uid: `approval_token:${tokenHash.slice(0, 12)}`, name: "Customer (Secure Approval Link)", role: "customer" },
        businessName: settings.profile?.businessName,
        requestId: ctx.requestId,
      });
    });
  } catch (err) {
    if (isAppError(err) && ["INVALID_APPROVAL_TOKEN", "TOKEN_ALREADY_USED", "TOKEN_REVOKED", "TOKEN_EXPIRED"].includes(err.rule ?? "")) {
      await writeSecurityEvent("estimate_approval_denied", {
        ip,
        repairId: input.repairId,
        estimateId: input.estimateId,
        rule: err.rule,
      });
    }
    throw err;
  }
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

/**
 * Legacy `/approve/<token>` links: resolve the single-use token to its Repair ID and hand off to the
 * tracking page, which validates the token again before any decision. Unknown tokens go to /track.
 */
export async function approvalLinkPath(rawToken: string): Promise<string> {
  const token = rawToken.trim();
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return "/track";
  const snap = await db().collection(COLLECTIONS.estimateApprovalTokens).doc(sha256(token)).get();
  const repairId = snap.exists ? (snap.get("repairId") as string | undefined) : undefined;
  return repairId ? trackingPathFor(repairId, token) : "/track";
}
