import { COLLECTIONS } from "@lsc/constants";
import type { RefurbishedListingDoc } from "@lsc/shared-types";
import type { refurbishedListingSchema, refurbishedPublishSchema, refurbishedRefSchema, z } from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { assertCanEdit, isPublisher, newWorkflowFields, requireAuthor, requirePublisher, workflowOf } from "./content-workflow";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { AppError } from "../errors";
import { db } from "../firebase";

const col = () => db().collection(COLLECTIONS.refurbishedListings);

/** Create or update a refurbished laptop listing (inventory.manage). Prices are integer paise. */
export async function upsertRefurbishedListing(ctx: CommandContext, input: z.output<typeof refurbishedListingSchema>) {
  requireAuthor(ctx, ["inventory.manage"]);
  const actor = actorOf(ctx);
  const publisher = isPublisher(ctx);
  const ref = input.listingId ? col().doc(input.listingId) : col().doc();
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (input.listingId && (!snap.exists || snap.get("deleted"))) throw new AppError("NOT_FOUND", "Listing not found.");
    // A laptop sold through Refurbished sales stays sold; cancel the sale to make it available again.
    if (snap.exists && snap.get("soldSaleId") && input.status !== "sold") {
      throw new AppError("BUSINESS_RULE", "This laptop was sold (sale recorded). Cancel the sale to put it back on sale.", { rule: "LISTING_SOLD", expose: true, fieldErrors: { status: ["Sold through a recorded sale"] } });
    }
    if (snap.exists) assertCanEdit(ctx, "refurbished", snap.data()!, { allowLiveWith: "inventory.manage" });
    const approved = snap.exists && workflowOf("refurbished", snap.data()!) === "approved";
    // Staff can't put a laptop on the website before a manager approves it: it stays hidden.
    const status = publisher || approved ? input.status : "hidden";
    if (!snap.exists) {
      // Same laptop twice (same brand + model + serial, or same title while still a draft) → refuse.
      if (input.serialNumber) {
        const dup = await tx.get(col().where("serialNumber", "==", input.serialNumber).limit(2));
        if (dup.docs.some((d) => !d.get("deleted"))) throw new AppError("CONFLICT", "A listing with this serial number already exists.", { expose: true, fieldErrors: { serialNumber: ["Already listed"] } });
      }
    }
    const { listingId: _ignored, ...data } = input;
    const doc = {
      ...data,
      status,
      serialNumber: data.serialNumber ?? null,
      graphics: data.graphics ?? null,
      batteryCondition: data.batteryCondition ?? null,
      description: data.description ?? null,
      id: ref.id,
      processor: data.processor ?? null,
      ramGb: data.ramGb ?? null,
      storage: data.storage ?? null,
      display: data.display ?? null,
      conditionNotes: data.conditionNotes ?? null,
      discountPaise: data.discountPaise ?? 0,
      deleted: false,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
      ...(snap.exists ? (snap.get("workflow") === "rejected" ? { workflow: "draft" } : {}) : { createdAt: FieldValue.serverTimestamp(), createdBy: actor.uid, soldSaleId: null, ...newWorkflowFields(ctx, status !== "hidden") }),
    };
    tx.set(ref, doc, { merge: true });
    writeAudit(tx, { action: snap.exists ? "refurbished.update" : "refurbished.create", actor, targetType: "refurbished", targetId: ref.id, summary: `${data.title} · ${data.status}`, after: { pricePaise: data.pricePaise, discountPaise: data.discountPaise ?? 0, status: data.status, images: data.images.length }, requestId: ctx.requestId });
    return { listingId: ref.id };
  });
}

/** Admin: remove a listing. Kept in the database (hidden) so past sales still show what was sold. */
export async function deleteRefurbishedListing(ctx: CommandContext, input: z.output<typeof refurbishedRefSchema>) {
  requirePublisherOrManager(ctx);
  const actor = actorOf(ctx);
  const ref = col().doc(input.listingId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("deleted")) throw new AppError("NOT_FOUND", "Listing not found.");
    tx.update(ref, { deleted: true, status: snap.get("status") === "sold" ? "sold" : "hidden", deletedAt: FieldValue.serverTimestamp(), deletedBy: actor.uid, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    writeAudit(tx, { action: "refurbished.delete", actor, targetType: "refurbished", targetId: ref.id, summary: `Deleted ${snap.get("title")}`, requestId: ctx.requestId });
    return { listingId: ref.id };
  });
}

/** Show (available) or hide a listing on the website in one tap. Sold laptops cannot be re-published here. */
export async function setRefurbishedPublished(ctx: CommandContext, input: z.output<typeof refurbishedPublishSchema>) {
  requirePublisher(ctx);
  const actor = actorOf(ctx);
  const ref = col().doc(input.listingId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("deleted")) throw new AppError("NOT_FOUND", "Listing not found.");
    if (snap.get("soldSaleId") || snap.get("status") === "sold") throw new AppError("BUSINESS_RULE", "This laptop is sold.", { rule: "LISTING_SOLD", expose: true });
    const status = input.published ? "available" : "hidden";
    if (snap.get("status") === status) return { listingId: ref.id, status };
    tx.update(ref, { status, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    writeAudit(tx, { action: input.published ? "refurbished.publish" : "refurbished.unpublish", actor, targetType: "refurbished", targetId: ref.id, summary: `${input.published ? "Published" : "Hidden"} ${snap.get("title")}`, requestId: ctx.requestId });
    return { listingId: ref.id, status };
  });
}

export type PublicRefurbishedItem = Omit<RefurbishedListingDoc, "createdBy" | "updatedBy" | "createdAt" | "updatedAt" | "deleted" | "soldSaleId" | "serialNumber" | "workflow" | "createdByUid" | "createdByName" | "reviewNote" | "reviewedByName"> & { discountPaise: number };

function toPublic(id: string, x: RefurbishedListingDoc): PublicRefurbishedItem {
  return {
    id, title: x.title, brand: x.brand, model: x.model, processor: x.processor ?? null, ramGb: x.ramGb ?? null, storage: x.storage ?? null, display: x.display ?? null,
    graphics: x.graphics ?? null, batteryCondition: x.batteryCondition ?? null, description: x.description ?? null,
    grade: x.grade, conditionNotes: x.conditionNotes ?? null, pricePaise: x.pricePaise, discountPaise: x.discountPaise ?? 0, warrantyMonths: x.warrantyMonths,
    images: Array.isArray(x.images) ? x.images : [], status: x.status,
  };
}

/** Public catalogue: only available admin-posted refurbished laptops, newest first. */
export async function listPublicRefurbished(): Promise<PublicRefurbishedItem[]> {
  try {
    const snap = await col().where("status", "==", "available").limit(150).get();
    const sorted = snap.docs
      .filter((d) => !d.get("deleted") && !d.get("soldSaleId"))
      .sort((a, b) => {
        const at = (a.get("updatedAt") as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const bt = (b.get("updatedAt") as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        return bt - at;
      });
    return sorted.slice(0, 60).map((d) => toPublic(d.id, d.data() as RefurbishedListingDoc));
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_CONFIGURED") return [];
    throw error;
  }
}

/** One public listing for its details page; null unless it is currently available. */
export async function getPublicRefurbished(listingId: string): Promise<PublicRefurbishedItem | null> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(listingId)) return null;
  try {
    const snap = await col().doc(listingId).get();
    if (!snap.exists || snap.get("deleted") || snap.get("soldSaleId") || snap.get("status") !== "available") return null;
    return toPublic(snap.id, snap.data() as RefurbishedListingDoc);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_CONFIGURED") return null;
    throw error;
  }
}

/** Removing a listing: managers/admin, or staff with "Manage inventory" (kept as before). */
function requirePublisherOrManager(ctx: CommandContext) {
  if (isPublisher(ctx)) return;
  if (ctx.caller?.role === "staff" && ctx.caller.permissions.includes("inventory.manage")) return;
  requirePublisher(ctx);
}
