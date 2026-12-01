import { COLLECTIONS } from "@lsc/constants";
import { COLLECTION_STATUSES } from "@lsc/business-rules";
import type {
  BookingDoc,
  EstimateApprovalTokenDoc,
  EstimateDoc,
  PublicEstimateApprovalView,
  PublicRepairTrackingResult,
  ServiceJobDoc,
  TimelineEvent,
} from "@lsc/shared-types";
import {
  contactRequestSchema,
  decideEstimateByTokenSchema,
  getEstimateByApprovalTokenSchema,
  trackRepairIdSchema,
  z,
} from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { actorOf, type CommandContext } from "../context";
import { deterministicId, sha256 } from "../crypto";
import { AppError } from "../errors";
import { db } from "../firebase";
import { notifyInApp } from "../notifications/outbox";
import { enforceRateLimit } from "../ratelimit";
import { getSettings } from "../settings";
import { businessDateKey } from "../time";
import { serviceRef } from "../timeline";
import { writeAudit, writeSecurityEvent } from "../audit";
import { applyEstimateDecisionInTx } from "./services";

const iso = (t: { toDate(): Date } | null | undefined) => (t ? t.toDate().toISOString() : null);

/**
 * Customer repair tracking using only an unpredictable Repair ID (e.g. RLR-7K4M-9P2X).
 * - No OTP, no Gmail, no customer account required.
 * - Strictly rate-limited per IP and per Repair ID.
 * - Returns ONLY customer-safe fields: never exposes phone, email, address, internal notes,
 *   staff details, dealer jobs, or internal financial breakdowns.
 */
export async function trackByRepairId(ctx: CommandContext, input: z.output<typeof trackRepairIdSchema>): Promise<PublicRepairTrackingResult> {
  const ip = ctx.ip ?? "unknown";
  await enforceRateLimit("track:ip", ip, 20, 600);
  await enforceRateLimit("track:id", input.repairId, 15, 600);

  const c = db();
  const jobSnap = await c.collection(COLLECTIONS.serviceJobs).where("repairId", "==", input.repairId).limit(1).get();
  const jobDoc = jobSnap.docs[0];
  if (jobDoc) {
    const job = { ...(jobDoc.data() as ServiceJobDoc), id: jobDoc.id };
    if (job.dealerId) {
      await writeSecurityEvent("tracking_dealer_blocked", { ip, repairId: input.repairId });
      throw new AppError("NOT_FOUND", "No repair record matches this Repair ID.");
    }
    const [timeline, estimates] = await Promise.all([
      c
        .collection(COLLECTIONS.serviceJobs)
        .doc(job.id)
        .collection(COLLECTIONS.serviceTimeline)
        .where("visibility", "==", "customer")
        .limit(100)
        .get(),
      c.collection(COLLECTIONS.estimates).where("serviceId", "==", job.id).limit(25).get(),
    ]);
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
      status: job.status,
      laptop: `${job.laptop.brand} ${job.laptop.model}`,
      problemCategory: job.problemCategory,
      preferredDate: null,
      preferredSlot: null,
      receivedAt: iso(job.receivedAt),
      lastUpdatedAt: iso(job.lastStatusAt) ?? iso(job.updatedAt) ?? new Date().toISOString(),
      readyForCollection: COLLECTION_STATUSES.includes(job.status),
      timeline: sortedTimeline.map((d) => {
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
          lines: e.lines,
          subtotalPaise: e.subtotalPaise,
          discountPaise: e.discountPaise,
          taxPaise: e.taxPaise,
          taxRateBps: e.taxRateBps,
          totalPaise: e.totalPaise,
          validUntil: e.validUntil,
          awaitingDecision: e.status === "PUBLISHED" && job.currentEstimateId === d.id && job.status === "AWAITING_CUSTOMER_APPROVAL",
        };
      }),
      warrantyUntil: iso(job.warranty?.until ?? null),
    };
  }

  // Fallback: check bookings that have not yet been converted to a service job.
  const bookingSnap = await c.collection(COLLECTIONS.bookings).where("repairId", "==", input.repairId).limit(1).get();
  const bookingDoc = bookingSnap.docs[0];
  if (bookingDoc) {
    const b = { ...(bookingDoc.data() as BookingDoc), id: bookingDoc.id };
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
      status: b.status,
      laptop: `${b.laptop.brand} ${b.laptop.model}`,
      problemCategory: b.problemCategory,
      preferredDate: b.preferredDate,
      preferredSlot: b.preferredSlot,
      receivedAt: null,
      lastUpdatedAt: iso(b.updatedAt) ?? iso(b.createdAt) ?? new Date().toISOString(),
      readyForCollection: false,
      timeline: sortedEvents.map((d) => ({
        type: "status",
        message: (d.get("message") as string) ?? "",
        toStatus: (d.get("toStatus") as BookingDoc["status"] | null) ?? null,
        at: iso(d.get("at")),
      })),
      estimates: [],
      warrantyUntil: null,
    };
  }

  await writeSecurityEvent("tracking_not_found", { ip, repairId: input.repairId });
  throw new AppError("NOT_FOUND", "No repair record matches this Repair ID.");
}

/**
 * Read an estimate approval link without consuming it.
 * - Never exposes customer phone, email, address, internal notes, or dealer details.
 * - Only hashes the incoming token (SHA-256) to look up the server-side record.
 */
export async function getEstimateByApprovalToken(
  ctx: CommandContext,
  input: z.output<typeof getEstimateByApprovalTokenSchema>,
): Promise<PublicEstimateApprovalView> {
  const ip = ctx.ip ?? "unknown";
  const tokenHash = sha256(input.token);
  await enforceRateLimit("approve-view:ip", ip, 30, 600);
  await enforceRateLimit("approve-view:tok", tokenHash.slice(0, 16), 20, 600);

  const tokSnap = await db().collection(COLLECTIONS.estimateApprovalTokens).doc(tokenHash).get();
  if (!tokSnap.exists) {
    await writeSecurityEvent("approval_token_invalid", { ip, tokenHashPrefix: tokenHash.slice(0, 12) });
    return {
      state: "INVALID",
      message: "This estimate approval link is invalid or could not be found.",
      repairId: null,
      laptop: null,
      estimate: null,
      expiresAt: null,
      decidedAt: null,
      decision: null,
    };
  }
  const tok = tokSnap.data() as EstimateApprovalTokenDoc;
  const [estSnap, jobSnap] = await Promise.all([
    db().collection(COLLECTIONS.estimates).doc(tok.estimateId).get(),
    serviceRef(tok.serviceId).get(),
  ]);
  const est = estSnap.exists ? (estSnap.data() as EstimateDoc) : null;
  const job = jobSnap.exists ? ({ ...(jobSnap.data() as ServiceJobDoc), id: jobSnap.id }) : null;
  const today = businessDateKey(ctx.now);
  const expiresAtIso = iso(tok.expiresAt);
  const estimateView = est
    ? {
        code: est.code,
        version: est.version,
        status: est.status,
        lines: est.lines,
        subtotalPaise: est.subtotalPaise,
        discountPaise: est.discountPaise,
        taxPaise: est.taxPaise,
        taxRateBps: est.taxRateBps,
        totalPaise: est.totalPaise,
        validUntil: est.validUntil,
        notes: est.notes ?? null,
      }
    : null;
  const laptop = job ? `${job.laptop.brand} ${job.laptop.model}` : null;
  const repairId = job?.repairId ?? tok.repairId;

  if (tok.usedAt) {
    return {
      state: "USED",
      message: `This approval link has already been used (${tok.decision === "approve" ? "approved" : "rejected"}).`,
      repairId,
      laptop,
      estimate: estimateView,
      expiresAt: expiresAtIso,
      decidedAt: iso(tok.usedAt),
      decision: tok.decision ?? null,
    };
  }
  if (tok.revokedAt) {
    return {
      state: "REVOKED",
      message: "This approval link is no longer active because a newer estimate was issued or a decision was already recorded.",
      repairId,
      laptop,
      estimate: estimateView,
      expiresAt: expiresAtIso,
      decidedAt: null,
      decision: null,
    };
  }
  const expiredByToken = tok.expiresAt.toMillis() <= ctx.now.getTime();
  const expiredByEstimate = !est || est.validUntil < today;
  if (expiredByToken || expiredByEstimate) {
    return {
      state: "EXPIRED",
      message: "This estimate approval link has expired. Please contact the service center for an updated estimate.",
      repairId,
      laptop,
      estimate: estimateView,
      expiresAt: expiresAtIso,
      decidedAt: null,
      decision: null,
    };
  }
  if (
    !job ||
    job.dealerId ||
    est.status !== "PUBLISHED" ||
    job.currentEstimateId !== est.id ||
    est.version !== tok.estimateVersion ||
    job.status !== "AWAITING_CUSTOMER_APPROVAL"
  ) {
    return {
      state: "SUPERSEDED",
      message: "This estimate is no longer awaiting a decision. Please use the latest approval link or contact the service center.",
      repairId,
      laptop,
      estimate: estimateView,
      expiresAt: expiresAtIso,
      decidedAt: null,
      decision: null,
    };
  }
  return {
    state: "VALID",
    message: "Please review the itemized repair estimate below and approve or reject it.",
    repairId,
    laptop,
    estimate: estimateView,
    expiresAt: expiresAtIso,
    decidedAt: null,
    decision: null,
  };
}

/**
 * Atomically validate and consume a single-use customer estimate approval token.
 * Rejects invalid, expired, revoked, already-used, or superseded/outdated tokens.
 */
export async function decideEstimateByToken(
  ctx: CommandContext,
  input: z.output<typeof decideEstimateByTokenSchema>,
) {
  const ip = ctx.ip ?? "unknown";
  const tokenHash = sha256(input.token);
  const tokenHashPrefix = tokenHash.slice(0, 12);
  await enforceRateLimit("approve-act:ip", ip, 15, 600);
  await enforceRateLimit("approve-act:tok", tokenHash.slice(0, 16), 8, 600);

  return db().runTransaction(async (tx) => {
    const tokRef = db().collection(COLLECTIONS.estimateApprovalTokens).doc(tokenHash);
    const tokSnap = await tx.get(tokRef);
    if (!tokSnap.exists) {
      throw new AppError("NOT_FOUND", "This estimate approval link is invalid.", { rule: "TOKEN_INVALID" });
    }
    const tok = tokSnap.data() as EstimateApprovalTokenDoc;
    const eRef = db().collection(COLLECTIONS.estimates).doc(tok.estimateId);
    const jRef = serviceRef(tok.serviceId);
    const [eSnap, jSnap, settings] = await Promise.all([tx.get(eRef), tx.get(jRef), getSettings(tx)]);

    if (tok.usedAt) {
      throw new AppError("CONFLICT", "This approval link has already been used.", { rule: "TOKEN_USED" });
    }
    if (tok.revokedAt) {
      throw new AppError("CONFLICT", "This approval link has been revoked because a newer estimate was issued or a decision was already recorded.", { rule: "TOKEN_REVOKED" });
    }
    const today = businessDateKey(ctx.now);
    if (tok.expiresAt.toMillis() <= ctx.now.getTime()) {
      throw new AppError("BUSINESS_RULE", "This approval link has expired. Please contact the service center for a fresh estimate link.", { rule: "TOKEN_EXPIRED" });
    }
    if (!eSnap.exists || !jSnap.exists) {
      throw new AppError("NOT_FOUND", "Estimate not found.");
    }
    const est = eSnap.data() as EstimateDoc;
    const job = { ...(jSnap.data() as ServiceJobDoc), id: jSnap.id };
    if (job.dealerId) {
      throw new AppError("NOT_FOUND", "Estimate not found.");
    }
    if (est.validUntil < today) {
      throw new AppError("BUSINESS_RULE", "This estimate has expired. Please ask the service center for a new estimate.", { rule: "ESTIMATE_EXPIRED" });
    }
    if (est.status !== "PUBLISHED" || job.currentEstimateId !== est.id || est.version !== tok.estimateVersion) {
      throw new AppError("CONFLICT", "This estimate was updated or is no longer active. Please use the latest approval link.", { rule: "ESTIMATE_SUPERSEDED" });
    }
    if (job.status !== "AWAITING_CUSTOMER_APPROVAL") {
      throw new AppError("INVALID_TRANSITION", "This service job is no longer awaiting customer approval.", { rule: "INVALID_TRANSITION" });
    }

    // Consume token atomically in the same transaction as the estimate & service transition.
    tx.update(tokRef, {
      usedAt: FieldValue.serverTimestamp(),
      decision: input.decision,
      decisionNote: input.note ?? null,
    });
    const nextJob = applyEstimateDecisionInTx(tx, {
      eRef,
      est,
      jobRef: jRef,
      job,
      actor: {
        uid: `approval_token:${tokenHashPrefix}`,
        name: "Customer (secure approval link)",
        role: "customer",
      },
      decision: input.decision,
      channel: "approval_link",
      note: input.note ?? null,
      businessName: settings.profile?.businessName,
      requestId: ctx.requestId,
      auditAfter: { tokenHashPrefix },
    });
    return {
      estimateId: est.id,
      estimateCode: est.code,
      version: est.version,
      repairId: job.repairId ?? job.code,
      decision: input.decision,
      status: nextJob.status,
    };
  });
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
    tx.update(ref, {
      status: input.status,
      handledBy: actor,
      handledAt: FieldValue.serverTimestamp(),
      ...(input.note !== undefined ? { note: input.note.trim() || null } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    writeAudit(tx, { action: "enquiry.update", actor, targetType: "enquiry", targetId: input.enquiryId, summary: `${snap.get("name")} → ${input.status}`, requestId: ctx.requestId });
    return { enquiryId: input.enquiryId, status: input.status };
  });
}
