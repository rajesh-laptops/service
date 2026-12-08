import type { z } from "@lsc/validation";
import type { offerIdSchema, saveOfferSchema, setOfferActiveSchema } from "@lsc/validation";
import { FieldValue, type Timestamp } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { deterministicId } from "../crypto";
import { AppError, forbidden } from "../errors";
import { db } from "../firebase";

/**
 * Offers & Promotions (admin). Offers are shared manually through WhatsApp Click-to-Chat; nothing
 * here sends a message. Deleting is a soft delete so the history and audit trail stay intact.
 */

const offers = () => db().collection("offers");

export interface OfferDoc {
  id: string;
  title: string;
  description: string;
  discountType: "percent" | "fixed" | "none";
  discountPercent: number | null;
  discountAmountPaise: number | null;
  originalPricePaise: number | null;
  offerPricePaise: number | null;
  startsOn: string;
  endsOn: string;
  appliesTo: string[];
  imageUrl: string | null;
  terms: string;
  active: boolean;
  deleted?: boolean;
  createdAt?: Timestamp;
  createdBy?: string;
  updatedAt?: Timestamp;
}

function requireAdmin(ctx: CommandContext) {
  if (ctx.caller?.role !== "admin") throw forbidden("Only the admin can manage offers.");
}

const toPlain = (d: FirebaseFirestore.DocumentSnapshot) => {
  const x = d.data() as OfferDoc;
  return {
    ...x,
    id: d.id,
    createdAt: x.createdAt ? x.createdAt.toMillis() : null,
    updatedAt: x.updatedAt ? x.updatedAt.toMillis() : null,
  };
};

export async function listOffers(ctx: CommandContext) {
  requireAdmin(ctx);
  const snap = await offers().orderBy("createdAt", "desc").limit(300).get();
  return { offers: snap.docs.filter((d) => d.get("deleted") !== true).map(toPlain) };
}

export async function saveOffer(ctx: CommandContext, input: z.output<typeof saveOfferSchema>) {
  requireAdmin(ctx);
  const actor = actorOf(ctx);
  const data = {
    title: input.title,
    description: input.description,
    discountType: input.discountType,
    discountPercent: input.discountType === "percent" ? (input.discountPercent ?? null) : null,
    discountAmountPaise: input.discountType === "fixed" ? (input.discountAmountPaise ?? null) : null,
    originalPricePaise: input.originalPricePaise ?? null,
    offerPricePaise: input.offerPricePaise ?? null,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    appliesTo: input.appliesTo,
    imageUrl: input.imageUrl ?? null,
    terms: input.terms,
    active: input.active,
  };
  return db().runTransaction(async (tx) => {
    if (input.offerId) {
      const ref = offers().doc(input.offerId);
      const snap = await tx.get(ref);
      if (!snap.exists || snap.get("deleted") === true) throw new AppError("NOT_FOUND", "This offer no longer exists.", { expose: true });
      tx.update(ref, { ...data, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
      writeAudit(tx, { action: "offer.update", actor, targetType: "offer", targetId: ref.id, summary: `Updated offer “${data.title}”`, requestId: ctx.requestId });
      return { offerId: ref.id, created: false };
    }
    // A retried "Create" (double tap, slow network) lands on the same document — no duplicates.
    const ref = input.clientRequestId ? offers().doc(deterministicId("offer", actor.uid, input.clientRequestId)) : offers().doc();
    const existing = await tx.get(ref);
    if (existing.exists) return { offerId: ref.id, created: false };
    tx.create(ref, { id: ref.id, ...data, deleted: false, createdAt: FieldValue.serverTimestamp(), createdBy: actor.uid, updatedAt: FieldValue.serverTimestamp() });
    writeAudit(tx, { action: "offer.create", actor, targetType: "offer", targetId: ref.id, summary: `Created offer “${data.title}”`, requestId: ctx.requestId });
    return { offerId: ref.id, created: true };
  });
}

export async function setOfferActive(ctx: CommandContext, input: z.output<typeof setOfferActiveSchema>) {
  requireAdmin(ctx);
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const ref = offers().doc(input.offerId);
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("deleted") === true) throw new AppError("NOT_FOUND", "This offer no longer exists.", { expose: true });
    tx.update(ref, { active: input.active, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    writeAudit(tx, { action: input.active ? "offer.activate" : "offer.deactivate", actor, targetType: "offer", targetId: ref.id, summary: `${input.active ? "Activated" : "Deactivated"} offer “${snap.get("title")}”`, requestId: ctx.requestId });
    return { offerId: ref.id, active: input.active };
  });
}

export async function deleteOffer(ctx: CommandContext, input: z.output<typeof offerIdSchema>) {
  requireAdmin(ctx);
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const ref = offers().doc(input.offerId);
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("deleted") === true) throw new AppError("NOT_FOUND", "This offer no longer exists.", { expose: true });
    tx.update(ref, { deleted: true, active: false, deletedAt: FieldValue.serverTimestamp(), deletedBy: actor.uid });
    writeAudit(tx, { action: "offer.delete", actor, targetType: "offer", targetId: ref.id, summary: `Deleted offer “${snap.get("title")}”`, requestId: ctx.requestId });
    return { offerId: ref.id, deleted: true };
  });
}

/**
 * Customers who can receive promotions on WhatsApp: valid mobile number and not opted out. With
 * `consentedOnly`, only customers who agreed to WhatsApp updates. Admin only; names and numbers
 * are used to open WhatsApp chats one by one (nothing is sent by the server).
 */
export async function listPromotionRecipients(ctx: CommandContext, input: { consentedOnly?: boolean }) {
  requireAdmin(ctx);
  const snap = await db().collection("customerProfiles").select("name", "phone", "whatsapp").limit(5000).get();
  const seen = new Set<string>();
  const recipients: { id: string; name: string; phone: string; consent: string }[] = [];
  for (const d of snap.docs) {
    const phone = String(d.get("phone") ?? "");
    const digits = phone.replace(/\D/g, "").slice(-10);
    const wa = (d.get("whatsapp") ?? {}) as { consent?: string; optedOut?: boolean };
    if (!/^[6-9]\d{9}$/.test(digits) || seen.has(digits)) continue;
    if (wa.optedOut || wa.consent === "revoked") continue;
    if (input.consentedOnly && wa.consent !== "granted") continue;
    seen.add(digits);
    recipients.push({ id: d.id, name: String(d.get("name") ?? "Customer"), phone: digits, consent: wa.consent ?? "unknown" });
  }
  recipients.sort((a, b) => a.name.localeCompare(b.name));
  return { recipients, total: snap.size };
}
