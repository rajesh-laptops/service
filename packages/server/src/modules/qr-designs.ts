import type { qrDesignRefSchema, saveQrDesignSchema, z } from "@lsc/validation";
import { FieldValue, type Timestamp } from "firebase-admin/firestore";
import { deterministicId } from "../crypto";
import { actorOf, type CommandContext } from "../context";
import { AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";

/**
 * Saved QR designs from the QR Studio. Each person (admin, staff, dealer) manages only their own;
 * reached through commands, so no client Firestore rules are needed.
 */
const designs = () => db().collection("qrDesigns");
const ROLES = new Set(["admin", "staff", "dealer"]);
const MAX_DESIGNS = 200;

function owner(ctx: CommandContext) {
  const c = ctx.caller;
  if (!c || !ROLES.has(c.role)) throw forbidden();
  return c;
}

export interface QrDesignView {
  id: string;
  name: string;
  type: string;
  fields: Record<string, string>;
  payload: string;
  style: unknown;
  updatedAtMs: number | null;
}

export async function listMyQrDesigns(ctx: CommandContext): Promise<{ designs: QrDesignView[] }> {
  const c = owner(ctx);
  const snap = await designs().where("ownerUid", "==", c.uid).limit(MAX_DESIGNS + 50).get();
  const rows = snap.docs
    .map((d) => d.data())
    .filter((d) => !d.deleted)
    .map((d) => ({ id: d.id as string, name: d.name as string, type: d.type as string, fields: (d.fields ?? {}) as Record<string, string>, payload: d.payload as string, style: d.style, updatedAtMs: (d.updatedAt as Timestamp | null)?.toMillis?.() ?? null }))
    .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
  return { designs: rows };
}

export async function saveQrDesign(ctx: CommandContext, input: z.output<typeof saveQrDesignSchema>) {
  const c = owner(ctx);
  const actor = actorOf(ctx);
  const ref = input.designId ? designs().doc(input.designId) : designs().doc(deterministicId("qr", c.uid, input.clientRequestId));
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists && snap.get("ownerUid") !== c.uid) throw forbidden();
    if (input.designId && (!snap.exists || snap.get("deleted"))) throw notFound("QR design");
    if (!snap.exists) {
      const count = await tx.get(designs().where("ownerUid", "==", c.uid).where("deleted", "==", false).count());
      if (count.data().count >= MAX_DESIGNS) throw new AppError("BUSINESS_RULE", `You can keep up to ${MAX_DESIGNS} QR designs. Delete some first.`, { rule: "QR_LIMIT", expose: true });
    }
    const data = { name: input.name, type: input.type, fields: input.fields, payload: input.payload, style: input.style, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor };
    if (snap.exists) tx.update(ref, data);
    else tx.create(ref, { ...data, id: ref.id, ownerUid: c.uid, ownerRole: c.role, deleted: false, createdAt: FieldValue.serverTimestamp() });
    return { designId: ref.id };
  });
}

export async function deleteQrDesign(ctx: CommandContext, input: z.output<typeof qrDesignRefSchema>) {
  const c = owner(ctx);
  const ref = designs().doc(input.designId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("deleted")) throw notFound("QR design");
    if (snap.get("ownerUid") !== c.uid) throw forbidden();
    tx.update(ref, { deleted: true, deletedAt: FieldValue.serverTimestamp() });
    return { designId: ref.id };
  });
}
