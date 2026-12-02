import { COLLECTIONS } from "@lsc/constants";
import { COLLECTION_STATUSES } from "@lsc/business-rules";
import type { BookingDoc, EstimateDoc, PublicRepairTrackingResult, ServiceJobDoc, TimelineEvent } from "@lsc/shared-types";
import { contactRequestSchema, repairIdDecisionSchema, trackRepairIdSchema, z } from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { actorOf, type CommandContext } from "../context";
import { deterministicId } from "../crypto";
import { AppError } from "../errors";
import { db } from "../firebase";
import { notifyInApp } from "../notifications/outbox";
import { enforceRateLimit } from "../ratelimit";
import { writeAudit, writeSecurityEvent } from "../audit";
import { recordCustomerApproval } from "./services";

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

/** Customer approves or rejects a published estimate using their unpredictable Repair ID. */
export async function decideEstimateByRepairId(ctx: CommandContext, input: z.output<typeof repairIdDecisionSchema>) {
  const ip = ctx.ip ?? "unknown";
  await enforceRateLimit("decide:ip", ip, 10, 600);
  await enforceRateLimit("decide:id", input.repairId, 6, 600);

  const jobSnap = await db().collection(COLLECTIONS.serviceJobs).where("repairId", "==", input.repairId).limit(1).get();
  const jobDoc = jobSnap.docs[0];
  if (!jobDoc) throw new AppError("NOT_FOUND", "No repair record matches this Repair ID.");
  const job = jobDoc.data() as ServiceJobDoc;
  if (job.dealerId) throw new AppError("NOT_FOUND", "No repair record matches this Repair ID.");

  const est = await db().collection(COLLECTIONS.estimates).doc(input.estimateId).get();
  if (!est.exists || est.get("serviceId") !== jobDoc.id) throw new AppError("NOT_FOUND", "Estimate not found.");

  return recordCustomerApproval(
    ctx,
    { estimateId: input.estimateId, version: input.version, decision: input.decision, note: input.note, channel: "portal" },
    { uid: `repair:${input.repairId}`, email: null },
  );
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
