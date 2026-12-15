/**
 * Promotional posts for the website (repair updates, offers, refurbished promos, workshop news).
 * Written only by the server; follows the content approval workflow (content-workflow.ts).
 * A post can be scheduled: it is approved now and appears on the website from `publishAt`.
 */
import type { saveSitePostSchema, sitePostRefSchema, z } from "@lsc/validation";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { notFound } from "../errors";
import { db } from "../firebase";
import { assertCanEdit, isPublisher, newWorkflowFields, requireAuthor, requirePublisher, SITE_POSTS } from "./content-workflow";

const col = () => db().collection(SITE_POSTS);

export async function saveSitePost(ctx: CommandContext, input: z.output<typeof saveSitePostSchema>) {
  requireAuthor(ctx);
  const actor = actorOf(ctx);
  const ref = input.postId ? col().doc(input.postId) : col().doc();
  return db().runTransaction(async (tx) => {
    const snap = input.postId ? await tx.get(ref) : null;
    if (input.postId && (!snap?.exists || snap.get("deleted"))) throw notFound("Post");
    if (snap?.exists) assertCanEdit(ctx, "post", snap.data()!);
    const fields = {
      title: input.title,
      caption: input.caption,
      category: input.category,
      images: input.images,
      link: input.link ?? null,
      publishAt: input.publishAt ? Timestamp.fromDate(new Date(input.publishAt)) : null,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    };
    if (snap?.exists) {
      // A rejected post that is edited goes back to draft so it can be resubmitted.
      tx.update(ref, { ...fields, ...(snap.get("workflow") === "rejected" ? { workflow: "draft" } : {}) });
    } else {
      // Publishers' posts go live straight away (or at the scheduled time); staff posts start as drafts.
      tx.create(ref, { id: ref.id, ...fields, status: isPublisher(ctx) ? "published" : "draft", deleted: false, createdAt: FieldValue.serverTimestamp(), ...newWorkflowFields(ctx, true) });
    }
    writeAudit(tx, { action: snap?.exists ? "post.update" : "post.create", actor, targetType: "post", targetId: ref.id, summary: input.title, requestId: ctx.requestId });
    return { postId: ref.id };
  });
}

/** Managers / admin: remove a post from the website and the lists (kept in the database for history). */
export async function deleteSitePost(ctx: CommandContext, input: z.output<typeof sitePostRefSchema>) {
  const actor = actorOf(ctx);
  const ref = col().doc(input.postId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("deleted")) throw notFound("Post");
    // Authors may delete their own drafts; anything else needs a manager.
    if (snap.get("status") !== "draft" || snap.get("createdByUid") !== ctx.caller?.uid) requirePublisher(ctx);
    tx.update(ref, { deleted: true, status: "archived", deletedAt: FieldValue.serverTimestamp(), deletedBy: actor.uid, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    writeAudit(tx, { action: "post.delete", actor, targetType: "post", targetId: ref.id, summary: `Deleted post ${snap.get("title")}`, requestId: ctx.requestId });
    return { postId: ref.id, deleted: true };
  });
}

export interface PublicSitePost {
  id: string;
  title: string;
  caption: string;
  category: string;
  images: string[];
  link: string | null;
  publishedAtMs: number;
}

/** Published posts whose time has come, newest first (plain data only). */
export async function listPublicSitePosts(limit = 30): Promise<PublicSitePost[]> {
  const snap = await col().where("status", "==", "published").limit(200).get();
  const now = Date.now();
  // A Timestamp, or its plain form ({seconds} / {_seconds}) after serialisation.
  const ms = (v: unknown) => {
    const t = v as { toMillis?: () => number; seconds?: number; _seconds?: number } | null;
    return t?.toMillis?.() ?? ((t?.seconds ?? t?._seconds) != null ? Number(t?.seconds ?? t?._seconds) * 1000 : 0);
  };
  return snap.docs
    .map((d) => d.data())
    .filter((d) => !d.deleted && (!d.publishAt || ms(d.publishAt) <= now))
    .map((d) => ({ id: String(d.id), title: String(d.title), caption: String(d.caption), category: String(d.category), images: (d.images as string[]) ?? [], link: (d.link as string | null) ?? null, publishedAtMs: ms(d.publishAt) || ms(d.publishedAt) || ms(d.createdAt) }))
    .sort((a, b) => b.publishedAtMs - a.publishedAtMs)
    .slice(0, limit);
}
