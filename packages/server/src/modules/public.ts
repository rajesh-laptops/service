import { COLLECTIONS } from "@lsc/constants";
import type { PublicTrackingResult, ServiceJobDoc } from "@lsc/shared-types";
import { contactRequestSchema, trackServiceSchema, type z } from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { type CommandContext } from "../context";
import { deterministicId } from "../crypto";
import { AppError } from "../errors";
import { db } from "../firebase";
import { notifyInApp } from "../notifications/outbox";
import { enforceRateLimit } from "../ratelimit";

/**
 * Public tracking: requires the Service ID AND the registered mobile number, is rate limited, and
 * returns only non-sensitive status information (no names, notes, prices or images).
 */
export async function trackService(ctx: CommandContext, input: z.output<typeof trackServiceSchema>): Promise<PublicTrackingResult> {
  await enforceRateLimit("track:ip", ctx.ip ?? "unknown", 15, 600);
  await enforceRateLimit("track:code", input.serviceCode, 8, 600);
  const snap = await db().collection(COLLECTIONS.serviceJobs).where("code", "==", input.serviceCode).limit(1).get();
  const job = snap.docs[0]?.data() as ServiceJobDoc | undefined;
  // Same response for "not found" and "phone mismatch" so the endpoint cannot be used to probe IDs.
  if (!job || job.customerPhone !== input.phone) throw new AppError("NOT_FOUND", "No service matches this Service ID and mobile number.");
  return {
    serviceCode: job.code,
    status: job.status,
    laptop: `${job.laptop.brand} ${job.laptop.model}`,
    receivedAt: job.receivedAt?.toDate().toISOString() ?? null,
    lastUpdatedAt: job.lastStatusAt?.toDate().toISOString() ?? job.updatedAt.toDate().toISOString(),
    readyForCollection: ["READY_FOR_COLLECTION", "PAYMENT_PENDING", "PARTIALLY_PAID", "PAID"].includes(job.status),
  };
}

export async function submitContactRequest(ctx: CommandContext, input: z.output<typeof contactRequestSchema>) {
  await enforceRateLimit("contact:ip", ctx.ip ?? "unknown", 5, 3600);
  const ref = db().collection("contactRequests").doc(deterministicId("contact", input.phone, input.clientRequestId));
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) return;
    tx.create(ref, { id: ref.id, name: input.name, phone: input.phone, message: input.message, status: "new", createdAt: FieldValue.serverTimestamp() });
    notifyInApp(tx, { recipientRole: "admin", title: `Contact request from ${input.name}`, body: input.message.slice(0, 140), link: "/admin/customers" });
  });
  return { received: true };
}
