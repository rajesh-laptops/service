import { COLLECTIONS } from "@lsc/constants";
import type { addServicePhotosSchema, removeServicePhotoSchema, z } from "@lsc/validation";
import { FieldValue, type DocumentSnapshot } from "firebase-admin/firestore";
import { writeAudit, writeAuditNow } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { isActiveDealerWithPermission } from "./dealers";

/**
 * Laptop photos for a repair: condition, damage, repair progress, components, completed.
 * Files live privately in Firebase Storage under `repairs/{serviceId}/photos/` (uploaded through
 * /api/uploads); this records each one on the repair with its Repair ID, Laptop ID, category,
 * uploader and time. Readers listen live to `serviceJobs/{id}/photos`.
 */
const photosOf = (serviceId: string) => db().collection(COLLECTIONS.serviceJobs).doc(serviceId).collection("photos");

async function assertCanWrite(ctx: CommandContext, job: DocumentSnapshot) {
  const c = ctx.caller!;
  if (c.role === "admin") return;
  if (c.role === "staff" && (c.permissions.includes("services.update") || c.permissions.includes("services.create"))) return;
  if (c.role === "dealer" && c.dealerId && job.get("dealerId") === c.dealerId && (await isActiveDealerWithPermission(c.dealerId))) return;
  throw forbidden();
}

export async function addServicePhotos(ctx: CommandContext, input: z.output<typeof addServicePhotosSchema>) {
  const jobRef = db().collection(COLLECTIONS.serviceJobs).doc(input.serviceId);
  const job = await jobRef.get();
  if (!job.exists) throw notFound("Repair");
  await assertCanWrite(ctx, job);
  const folder = `/api/media/repairs/${input.serviceId}/photos/`;
  if (input.urls.some((u) => !u.startsWith(folder))) throw new AppError("VALIDATION_FAILED", "Photos must be uploaded to this repair.", { expose: true });
  const actor = actorOf(ctx);
  const batch = db().batch();
  const ids: string[] = [];
  for (const url of input.urls) {
    const ref = photosOf(input.serviceId).doc();
    ids.push(ref.id);
    batch.create(ref, {
      id: ref.id,
      serviceId: input.serviceId,
      repairId: (job.get("repairId") as string | null) ?? null,
      laptopId: (job.get("laptopId") as string | null) ?? null,
      serviceCode: job.get("code") as string,
      dealerId: (job.get("dealerId") as string | null) ?? null,
      url,
      category: input.category,
      caption: input.caption ?? null,
      uploadedBy: actor,
      removed: false,
      createdAt: FieldValue.serverTimestamp(),
    });
  }
  batch.update(jobRef, { photoCount: FieldValue.increment(input.urls.length), updatedAt: FieldValue.serverTimestamp() });
  await batch.commit();
  await writeAuditNow({ action: "service.photos.add", actor, targetType: "service", targetId: input.serviceId, summary: `${input.urls.length} ${input.category} photo(s) added to ${job.get("code")}`, after: { category: input.category, count: input.urls.length }, requestId: ctx.requestId });
  return { photoIds: ids };
}

/** Hide a photo (kept for the audit trail). Admin, or whoever uploaded it. */
export async function removeServicePhoto(ctx: CommandContext, input: z.output<typeof removeServicePhotoSchema>) {
  const c = ctx.caller!;
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const ref = photosOf(input.serviceId).doc(input.photoId);
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("removed")) throw notFound("Photo");
    if (c.role !== "admin" && (snap.get("uploadedBy.uid") as string) !== c.uid) throw forbidden("Only the person who added this photo or an admin can remove it.");
    tx.update(ref, { removed: true, removedBy: actor, removedAt: FieldValue.serverTimestamp() });
    tx.update(db().collection(COLLECTIONS.serviceJobs).doc(input.serviceId), { photoCount: FieldValue.increment(-1), updatedAt: FieldValue.serverTimestamp() });
    writeAudit(tx, { action: "service.photos.remove", actor, targetType: "service", targetId: input.serviceId, summary: `Photo removed (${snap.get("category")})`, before: { url: snap.get("url") }, after: null, reason: input.reason ?? null, requestId: ctx.requestId });
    return { photoId: input.photoId };
  });
}
