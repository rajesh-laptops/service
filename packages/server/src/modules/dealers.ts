import { canTransitionSubmission, dealerTxnEffect, validateDealerTxn } from "@lsc/business-rules";
import { COLLECTIONS, type DealerTxnType, type SubmissionStatus } from "@lsc/constants";
import type { Actor, DealerProfile, DealerSubmissionDoc } from "@lsc/shared-types";
import {
  convertSubmissionSchema,
  createDealerAccountSchema,
  dealerLedgerSchema,
  dealerSubmissionSchema,
  reviewSubmissionSchema,
  updateDealerSchema,
  updateDealerSubmissionSchema,
  type z,
} from "@lsc/validation";
import { FieldValue, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { bumpSummary, inc } from "../aggregates";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { deterministicId, randomToken, sha256 } from "../crypto";
import { assertRule, AppError, forbidden, notFound } from "../errors";
import { adminAuth, db } from "../firebase";
import { reserveNumber } from "../ids";
import { notifyInApp } from "../notifications/outbox";
import { getSettings } from "../settings";
import { createServiceFromSource } from "./services";
import { syncClaims } from "./users";
import { Timestamp } from "firebase-admin/firestore";

const dealers = () => db().collection(COLLECTIONS.dealerProfiles);
const submissions = () => db().collection(COLLECTIONS.dealerSubmissions);

/* ================================ ledger ==================================== */

export interface DealerLedgerRead {
  ref: DocumentReference;
  dealer: DealerProfile;
}

export async function readDealerForLedger(tx: Transaction, dealerId: string): Promise<DealerLedgerRead> {
  const ref = dealers().doc(dealerId);
  const snap = await tx.get(ref);
  if (!snap.exists) throw notFound("Dealer");
  return { ref, dealer: { ...(snap.data() as DealerProfile), id: snap.id } };
}

/**
 * Append an immutable ledger entry. The dealer balance is DERIVED: it is recomputed from the
 * previous balance and this entry inside the same transaction, never edited directly.
 */
export function postDealerTxnInTx(tx: Transaction, read: DealerLedgerRead, t: { type: DealerTxnType; amountPaise: number; serviceId?: string | null; reference?: string | null; notes?: string | null; actor: Actor }, id?: string): string {
  assertRule(validateDealerTxn(t.type, t.amountPaise));
  const effect = dealerTxnEffect(t.type, t.amountPaise);
  const balanceAfter = (read.dealer.balancePaise ?? 0) + effect;
  const ref = id ? db().collection(COLLECTIONS.dealerTransactions).doc(id) : db().collection(COLLECTIONS.dealerTransactions).doc();
  tx.create(ref, {
    id: ref.id,
    dealerId: read.dealer.id,
    serviceId: t.serviceId ?? null,
    type: t.type,
    amountPaise: t.amountPaise,
    currency: "INR",
    reference: t.reference ?? null,
    notes: t.notes ?? null,
    status: "POSTED",
    balanceAfterPaise: balanceAfter,
    createdBy: t.actor.uid,
    createdByName: t.actor.name,
    createdAt: FieldValue.serverTimestamp(),
  });
  tx.update(read.ref, { balancePaise: balanceAfter, updatedAt: FieldValue.serverTimestamp() });
  bumpSummary(tx, { dealerOutstandingPaise: inc(effect) });
  read.dealer.balancePaise = balanceAfter;
  return ref.id;
}

export async function createDealerLedgerTransaction(ctx: CommandContext, input: z.output<typeof dealerLedgerSchema>) {
  const actor = actorOf(ctx);
  const id = deterministicId("dealer-txn", input.dealerId, input.clientRequestId);
  return db().runTransaction(async (tx) => {
    const existing = await tx.get(db().collection(COLLECTIONS.dealerTransactions).doc(id));
    if (existing.exists) return { transactionId: id, balancePaise: existing.get("balanceAfterPaise") as number, duplicate: true };
    const read = await readDealerForLedger(tx, input.dealerId);
    if (input.type === "ADJUSTMENT" && !input.notes) throw new AppError("VALIDATION_FAILED", "Adjustments require a note explaining the reason.");
    const txnId = postDealerTxnInTx(tx, read, { ...input, actor }, id);
    writeAudit(tx, { action: `dealer_ledger.${input.type.toLowerCase()}`, actor, targetType: "dealer", targetId: input.dealerId, summary: `${input.type} ₹${(input.amountPaise / 100).toFixed(2)}`, reason: input.notes ?? null, requestId: ctx.requestId });
    return { transactionId: txnId, balancePaise: read.dealer.balancePaise, duplicate: false };
  });
}

export const recordDealerSettlement = (ctx: CommandContext, input: Omit<z.output<typeof dealerLedgerSchema>, "type">) =>
  createDealerLedgerTransaction(ctx, { ...input, type: "SETTLEMENT" });

/* =============================== profiles ================================== */

export async function createDealer(ctx: CommandContext, input: z.output<typeof createDealerAccountSchema>) {
  const actor = actorOf(ctx);
  const existing = await dealers().where("phone", "==", input.phone).limit(1).get();
  if (!existing.empty) throw new AppError("CONFLICT", "A dealer with this phone number already exists.");
  let uid: string | null = null;
  if (input.createLogin) {
    try {
      uid = (await adminAuth().createUser({ email: input.email, displayName: input.ownerName, password: randomToken(24) })).uid;
    } catch (cause) {
      if ((cause as { code?: string }).code === "auth/email-already-exists") throw new AppError("CONFLICT", "An account with this email already exists.");
      throw cause;
    }
  }
  const ref = dealers().doc();
  const result = await db().runTransaction(async (tx) => {
    const settings = await getSettings(tx);
    const number = await reserveNumber(tx, "dealer", settings.numbering.dealer);
    number.commit();
    tx.create(ref, {
      id: ref.id,
      code: number.code,
      uid,
      businessName: input.businessName,
      ownerName: input.ownerName,
      phone: input.phone,
      email: input.email,
      address: input.address,
      city: input.city,
      businessType: input.businessType,
      status: uid ? "invited" : "active",
      discountBps: input.discountBps,
      notes: input.notes ?? null,
      balancePaise: 0,
      totalSubmissions: 0,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
    });
    if (uid) {
      tx.create(db().collection(COLLECTIONS.users).doc(uid), {
        uid,
        role: "dealer",
        status: "invited",
        displayName: input.ownerName,
        email: input.email,
        phone: input.phone,
        permissions: [],
        preferredLocale: "en",
        customerId: null,
        dealerId: ref.id,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        createdBy: actor.uid,
      });
    }
    bumpSummary(tx, { totals: { dealers: inc(1) } });
    writeAudit(tx, { action: "dealer.create", actor, targetType: "dealer", targetId: ref.id, summary: `${number.code} ${input.businessName}`, requestId: ctx.requestId });
    return { dealerId: ref.id, code: number.code };
  });
  let invitePath: string | null = null;
  if (uid) {
    await syncClaims(uid, { role: "dealer", status: "invited", permissions: [], dealerId: ref.id, customerId: null });
    const token = randomToken(32);
    await db().collection(COLLECTIONS.invitations).doc(sha256(token)).set({ uid, email: input.email, role: "dealer", createdBy: actor.uid, used: false, expiresAt: Timestamp.fromMillis(Date.now() + 72 * 3600_000), createdAt: FieldValue.serverTimestamp() });
    invitePath = `/invite/${token}`;
  }
  return { ...result, uid, invitePath };
}

export async function updateDealer(ctx: CommandContext, input: z.output<typeof updateDealerSchema>) {
  const actor = actorOf(ctx);
  const { dealerId, ...patch } = input;
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(dealers().doc(dealerId));
    if (!snap.exists) throw notFound("Dealer");
    // Balance and code are never editable here.
    tx.update(snap.ref, { ...patch, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    writeAudit(tx, { action: "dealer.update", actor, targetType: "dealer", targetId: dealerId, summary: "Dealer profile updated", before: snap.data(), after: patch, requestId: ctx.requestId });
    return { dealerId };
  });
}

/* ============================== submissions ================================ */

function dealerScope(ctx: CommandContext): string {
  const c = ctx.caller!;
  if (c.role !== "dealer" || !c.dealerId) throw forbidden();
  return c.dealerId;
}

function validateDealerUploads(paths: string[], dealerId: string, requestKey: string) {
  const prefix = `dealers/${dealerId}/submissions/${requestKey}/`;
  if (paths.some((p) => !p.startsWith(prefix))) throw new AppError("VALIDATION_FAILED", "Invalid upload path.");
}

export async function createDealerSubmission(ctx: CommandContext, input: z.output<typeof dealerSubmissionSchema>) {
  const dealerId = dealerScope(ctx);
  const actor = actorOf(ctx);
  validateDealerUploads([...input.images, ...(input.voiceNote ? [input.voiceNote] : [])], dealerId, input.clientRequestId);
  const ref = submissions().doc(deterministicId("submission", dealerId, input.clientRequestId));
  return db().runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    if (existing.exists) return { submissionId: ref.id, code: existing.get("code") as string, duplicate: true };
    const dealerSnap = await tx.get(dealers().doc(dealerId));
    if (!dealerSnap.exists || dealerSnap.get("status") !== "active") throw forbidden("Your dealer account is not active.");
    const settings = await getSettings(tx);
    const number = await reserveNumber(tx, "submission", settings.numbering.submission);
    number.commit();
    const status: SubmissionStatus = input.asDraft ? "DRAFT" : "SUBMITTED";
    tx.create(ref, {
      id: ref.id,
      code: number.code,
      dealerId,
      dealerName: dealerSnap.get("businessName") as string,
      endCustomerName: input.endCustomerName,
      endCustomerPhone: input.endCustomerPhone,
      laptop: { brand: input.laptop.brand, model: input.laptop.model, serialNumber: input.laptop.serialNumber ?? null },
      problemCategory: input.problemCategory,
      description: input.description,
      physicalCondition: input.physicalCondition,
      accessories: input.accessories ?? null,
      images: input.images,
      voiceNote: input.voiceNote ?? null,
      uploadKey: input.clientRequestId,
      preferredLocale: input.preferredLocale,
      notes: input.notes ?? null,
      status,
      reviewNote: null,
      dealerPricePaise: null,
      serviceId: null,
      serviceCode: null,
      serviceStatus: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
    });
    tx.update(dealerSnap.ref, { totalSubmissions: inc(1) });
    if (status === "SUBMITTED") notifyInApp(tx, { recipientRole: "admin", title: `Dealer submission ${number.code}`, body: `${dealerSnap.get("businessName")} · ${input.laptop.brand} ${input.laptop.model}`, link: `/admin/dealers?submission=${ref.id}` });
    writeAudit(tx, { action: "submission.create", actor, targetType: "dealerSubmission", targetId: ref.id, summary: `${number.code} ${status}`, requestId: ctx.requestId });
    return { submissionId: ref.id, code: number.code, duplicate: false };
  });
}

export async function updateDealerSubmission(ctx: CommandContext, input: z.output<typeof updateDealerSubmissionSchema>) {
  const dealerId = dealerScope(ctx);
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(submissions().doc(input.submissionId));
    if (!snap.exists || snap.get("dealerId") !== dealerId) throw notFound("Submission");
    const sub = snap.data() as DealerSubmissionDoc & { uploadKey: string };
    if (sub.status !== "DRAFT" && sub.status !== "NEEDS_INFORMATION") throw new AppError("INVALID_TRANSITION", "This submission can no longer be edited.", { rule: "INVALID_TRANSITION" });
    validateDealerUploads([...(input.images ?? []), ...(input.voiceNote ? [input.voiceNote] : [])], dealerId, sub.uploadKey);
    const { submissionId: _id, submit, asDraft: _d, laptop, ...rest } = input;
    const patch: Record<string, unknown> = { ...rest, updatedAt: FieldValue.serverTimestamp() };
    if (laptop) patch.laptop = { brand: laptop.brand, model: laptop.model, serialNumber: laptop.serialNumber ?? null };
    if (submit) {
      assertRule(canTransitionSubmission(sub.status, "SUBMITTED"));
      patch.status = "SUBMITTED";
      notifyInApp(tx, { recipientRole: "admin", title: `Dealer submission ${sub.code} ${sub.status === "NEEDS_INFORMATION" ? "updated" : "submitted"}`, body: sub.dealerName, link: `/admin/dealers?submission=${sub.id}` });
    }
    tx.update(snap.ref, patch);
    writeAudit(tx, { action: "submission.update", actor, targetType: "dealerSubmission", targetId: sub.id, summary: `${sub.code} updated${submit ? " and submitted" : ""}`, requestId: ctx.requestId });
    return { submissionId: sub.id, status: (patch.status as SubmissionStatus) ?? sub.status };
  });
}

const REVIEW_TARGET: Record<z.output<typeof reviewSubmissionSchema>["action"], SubmissionStatus> = {
  under_review: "UNDER_REVIEW",
  request_info: "NEEDS_INFORMATION",
  accept: "ACCEPTED",
  reject: "REJECTED",
  cancel: "CANCELLED",
};

export async function reviewDealerSubmission(ctx: CommandContext, input: z.output<typeof reviewSubmissionSchema>) {
  const actor = actorOf(ctx);
  const caller = ctx.caller!;
  const to = REVIEW_TARGET[input.action];
  if (caller.role === "dealer" && input.action !== "cancel") throw forbidden();
  if ((input.action === "reject" || input.action === "request_info") && !input.note) throw new AppError("VALIDATION_FAILED", "Please add a note for the dealer.");
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(submissions().doc(input.submissionId));
    if (!snap.exists) throw notFound("Submission");
    const sub = snap.data() as DealerSubmissionDoc;
    if (caller.role === "dealer" && sub.dealerId !== caller.dealerId) throw notFound("Submission");
    assertRule(canTransitionSubmission(sub.status, to));
    const dealerUser = await tx.get(db().collection(COLLECTIONS.users).where("dealerId", "==", sub.dealerId).limit(1));
    tx.update(snap.ref, {
      status: to,
      reviewNote: input.note ?? sub.reviewNote ?? null,
      ...(input.dealerPricePaise !== undefined ? { dealerPricePaise: input.dealerPricePaise } : {}),
      updatedAt: FieldValue.serverTimestamp(),
      reviewedBy: actor.uid,
    });
    const hist = snap.ref.collection("events").doc();
    tx.create(hist, { from: sub.status, to, note: input.note ?? null, actor, at: FieldValue.serverTimestamp() });
    if (!dealerUser.empty && caller.role !== "dealer") {
      notifyInApp(tx, { recipientUid: dealerUser.docs[0]!.id, title: `${sub.code}: ${to.replace(/_/g, " ").toLowerCase()}`, body: input.note ?? "", link: `/dealer/submissions/${sub.id}` });
    }
    writeAudit(tx, { action: `submission.${input.action}`, actor, targetType: "dealerSubmission", targetId: sub.id, summary: `${sub.code}: ${sub.status} → ${to}`, reason: input.note ?? null, requestId: ctx.requestId });
    return { submissionId: sub.id, status: to };
  });
}

export async function convertDealerSubmissionToService(ctx: CommandContext, input: z.output<typeof convertSubmissionSchema>) {
  return createServiceFromSource(ctx, { kind: "dealer", submissionId: input.submissionId, assignedTechnicianId: input.assignedTechnicianId });
}
