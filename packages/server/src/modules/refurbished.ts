import { COLLECTIONS } from "@lsc/constants";
import type { RefurbishedListingDoc } from "@lsc/shared-types";
import { refurbishedListingSchema, type z } from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { AppError } from "../errors";
import { db } from "../firebase";

const col = () => db().collection(COLLECTIONS.refurbishedListings);

/** Create or update a refurbished laptop listing (inventory.manage). Prices are integer paise. */
export async function upsertRefurbishedListing(ctx: CommandContext, input: z.output<typeof refurbishedListingSchema>) {
  const actor = actorOf(ctx);
  const ref = input.listingId ? col().doc(input.listingId) : col().doc();
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (input.listingId && !snap.exists) throw new AppError("NOT_FOUND", "Listing not found.");
    const { listingId: _ignored, ...data } = input;
    const doc = {
      ...data,
      id: ref.id,
      processor: data.processor ?? null,
      ramGb: data.ramGb ?? null,
      storage: data.storage ?? null,
      display: data.display ?? null,
      conditionNotes: data.conditionNotes ?? null,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
      ...(snap.exists ? {} : { createdAt: FieldValue.serverTimestamp(), createdBy: actor.uid }),
    };
    tx.set(ref, doc, { merge: true });
    writeAudit(tx, { action: snap.exists ? "refurbished.update" : "refurbished.create", actor, targetType: "refurbished", targetId: ref.id, summary: `${data.title} · ${data.status}`, after: { pricePaise: data.pricePaise, status: data.status }, requestId: ctx.requestId });
    return { listingId: ref.id };
  });
}

/** Public catalogue: only listings marked available or reserved, newest first. */
export async function listPublicRefurbished(): Promise<Omit<RefurbishedListingDoc, "createdBy" | "updatedBy" | "createdAt" | "updatedAt">[]> {
  const snap = await col().where("status", "in", ["available", "reserved"]).limit(100).get();
  const sorted = [...snap.docs].sort((a, b) => {
    const at = (a.get("updatedAt") as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    const bt = (b.get("updatedAt") as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    return bt - at;
  });
  return sorted.slice(0, 24).map((d) => {
    const x = d.data() as RefurbishedListingDoc;
    return {
      id: d.id, title: x.title, brand: x.brand, model: x.model, processor: x.processor, ramGb: x.ramGb, storage: x.storage, display: x.display,
      grade: x.grade, conditionNotes: x.conditionNotes, pricePaise: x.pricePaise, warrantyMonths: x.warrantyMonths, images: x.images, status: x.status,
    } as never;
  });
}
