import { COLLECTIONS } from "@lsc/constants";
import type { MediaItemDoc } from "@lsc/shared-types";
import type { deleteMediaItemSchema, upsertMediaItemSchema, z } from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { assertCanEdit, isPublisher, newWorkflowFields, requireAuthor } from "./content-workflow";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { AppError, notFound } from "../errors";
import { db } from "../firebase";

const media = () => db().collection(COLLECTIONS.mediaItems);

/** Public active gallery & approved Instagram embeds, ordered by displayOrder. */
export async function listPublicMedia(): Promise<MediaItemDoc[]> {
  const snap = await media().where("active", "==", true).limit(100).get();
  // Only plain public fields: Firestore Timestamps / staff ids must not reach the browser (they
  // can't be passed to client components and aren't public anyway).
  return snap.docs
    .map((d) => {
      const m = d.data() as MediaItemDoc;
      return { id: d.id, type: m.type, title: m.title, caption: m.caption ?? null, category: m.category ?? null, altText: m.altText ?? null, instagramUrl: m.instagramUrl ?? null, storagePath: m.storagePath ?? null, thumbnailPath: m.thumbnailPath ?? null, displayOrder: m.displayOrder ?? 0, active: m.active === true } as MediaItemDoc;
    })
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
    .slice(0, 60);
}

export async function upsertMediaItem(ctx: CommandContext, input: z.output<typeof upsertMediaItemSchema>) {
  requireAuthor(ctx);
  if (input.type !== "photo") throw new AppError("FORBIDDEN", "Only photo items may be created or edited.");
  const actor = actorOf(ctx);
  const publisher = isPublisher(ctx);
  const ctype = "gallery";
  return db().runTransaction(async (tx) => {
    const ref = input.mediaId ? media().doc(input.mediaId) : media().doc();
    const existing = input.mediaId ? await tx.get(ref) : null;
    if (input.mediaId && !existing?.exists) throw notFound("Media item");
    if (existing?.exists && existing.get("type") !== "photo") throw new AppError("FORBIDDEN", "Existing video and Instagram records are read-only.");
    if (existing?.exists) assertCanEdit(ctx, ctype, existing.data()!);

    const payload = {
      id: ref.id,
      type: input.type,
      title: input.title,
      caption: input.caption ?? null,
      instagramUrl: null,
      // Photos/videos: main media. Instagram reels: optional short MP4/WebM hover preview clip.
      storagePath: input.storagePath ?? null,
      // Videos: poster image. Instagram reels: the owner's 9:16 cover image shown on the home page.
      thumbnailPath: null,
      category: input.category ?? null,
      altText: input.altText ?? null,
      displayOrder: input.displayOrder,
      // Staff uploads stay off the website until a manager approves them.
      active: publisher ? input.active : false,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    };
    if (existing?.exists) {
      tx.update(ref, { ...payload, ...(publisher ? {} : { active: existing.get("active") === true }), ...(existing.get("workflow") === "rejected" ? { workflow: "draft" } : {}) });
    } else {
      tx.create(ref, { ...payload, createdAt: FieldValue.serverTimestamp(), createdBy: actor.uid, ...newWorkflowFields(ctx, payload.active) });
    }
    writeAudit(tx, {
      action: existing?.exists ? "media.update" : "media.create",
      actor,
      targetType: "mediaItem",
      targetId: ref.id,
      summary: `${input.type}: ${input.title}`,
      requestId: ctx.requestId,
    });
    return { mediaId: ref.id };
  });
}

export async function deleteMediaItem(ctx: CommandContext, input: z.output<typeof deleteMediaItemSchema>) {
  await requirePublisherOrOwnDraft(ctx, input.mediaId);
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const ref = media().doc(input.mediaId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Media item");
    if (snap.get("type") !== "photo") throw new AppError("FORBIDDEN", "Existing video and Instagram records are read-only.");
    const title = (snap.get("title") as string | undefined) ?? input.mediaId;
    tx.delete(ref);
    writeAudit(tx, {
      action: "media.delete",
      actor,
      targetType: "mediaItem",
      targetId: input.mediaId,
      summary: `Removed media item: ${title}`,
      requestId: ctx.requestId,
    });
    return { mediaId: input.mediaId };
  });
}

/** Managers/admin delete anything; staff only their own items that were never published. */
async function requirePublisherOrOwnDraft(ctx: CommandContext, id: string) {
  if (isPublisher(ctx)) return;
  const snap = await media().doc(id).get();
  if (!snap.exists) return;
  assertCanEdit(ctx, snap.get("type") === "instagram" ? "instagram" : "gallery", snap.data()!);
}
