/**
 * Website content approval workflow, shared by refurbished listings, blogs, posts, gallery and
 * Instagram entries.
 *
 *   Staff (content.create)      → create & edit their own drafts, submit for approval
 *   Manager (content.publish)   → review, approve / reject, publish / unpublish / archive
 *   Admin                       → everything
 *
 * "Manager" is a staff member the admin gives the "Approve & publish website content" permission
 * (Admin → Roles & permissions). All rules are enforced here on the server; the browser can't write
 * these collections directly (Firestore rules deny all client writes).
 *
 * Every content document carries: workflow (draft | pending | approved | rejected), createdByUid /
 * createdByName, submittedAt, reviewedBy / reviewedByName / reviewedAt / reviewNote, publishedAt /
 * publishedBy. Documents saved before this existed have no `workflow`: they count as approved when
 * live and as drafts otherwise.
 */
import type { contentRefSchema, listContentSchema, reviewContentSchema, setContentPublishedSchema, z } from "@lsc/validation";
import { COLLECTIONS } from "@lsc/constants";
import { FieldValue, type DocumentData, type Transaction } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";

export const CONTENT_TYPES = ["refurbished", "blog", "post", "gallery", "instagram"] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];
export type Workflow = "draft" | "pending" | "approved" | "rejected";

export const SITE_POSTS = "sitePosts";

const COLLECTION_OF: Record<ContentType, string> = {
  refurbished: COLLECTIONS.refurbishedListings,
  blog: COLLECTIONS.blogPosts,
  post: SITE_POSTS,
  gallery: COLLECTIONS.mediaItems,
  instagram: COLLECTIONS.mediaItems,
};

const LABEL: Record<ContentType, string> = { refurbished: "Refurbished laptop", blog: "Blog", post: "Post", gallery: "Gallery item", instagram: "Instagram post" };

/** Admin, or staff with "Approve & publish website content" (settings.manage keeps its old rights). */
export function isPublisher(ctx: CommandContext): boolean {
  const c = ctx.caller;
  if (!c) return false;
  if (c.role === "admin") return true;
  return c.role === "staff" && (c.permissions.includes("content.publish") || c.permissions.includes("settings.manage"));
}

/** May create drafts: publishers, staff with content.create, or the module's own manage permission. */
export function canAuthor(ctx: CommandContext, extra: string[] = []): boolean {
  if (isPublisher(ctx)) return true;
  const c = ctx.caller;
  return c?.role === "staff" && [...extra, "content.create"].some((p) => c.permissions.includes(p as never));
}

export function requireAuthor(ctx: CommandContext, extra: string[] = []) {
  if (!canAuthor(ctx, extra)) throw forbidden("You don't have permission to create website content.");
}

export function requirePublisher(ctx: CommandContext) {
  if (!isPublisher(ctx)) throw forbidden("Only a manager or the admin can approve and publish content.");
}

/** Is a document live on the website? (type-specific) */
export function isLive(type: ContentType, d: DocumentData): boolean {
  if (d.deleted) return false;
  switch (type) {
    case "refurbished":
      return d.status === "available" || d.status === "reserved" || d.status === "sold";
    case "blog":
      return d.status === "PUBLISHED";
    case "post":
      return d.status === "published";
    default:
      return d.active === true;
  }
}

export function workflowOf(type: ContentType, d: DocumentData): Workflow {
  const w = d.workflow as Workflow | undefined;
  if (w) return w;
  return isLive(type, d) ? "approved" : "draft";
}

/** Fields for a brand-new document saved by `ctx`. Publishers' items start approved. */
export function newWorkflowFields(ctx: CommandContext, publishNow: boolean) {
  const actor = actorOf(ctx);
  const pub = isPublisher(ctx);
  return {
    workflow: (pub ? "approved" : "draft") as Workflow,
    createdByUid: actor.uid,
    createdByName: actor.name,
    submittedAt: null,
    reviewedBy: pub ? actor.uid : null,
    reviewedByName: pub ? actor.name : null,
    reviewedAt: pub ? FieldValue.serverTimestamp() : null,
    reviewNote: null,
    publishedAt: pub && publishNow ? FieldValue.serverTimestamp() : null,
    publishedBy: pub && publishNow ? actor.uid : null,
  };
}

/**
 * A non-publisher may edit only their own items that are not live yet (draft, pending, rejected).
 * Editing a rejected item puts it back to draft so it can be fixed and resubmitted.
 */
export function assertCanEdit(ctx: CommandContext, type: ContentType, d: DocumentData, opts: { allowLiveWith?: string } = {}) {
  if (isPublisher(ctx)) return;
  const c = ctx.caller!;
  const own = (d.createdByUid ?? d.createdBy) === c.uid;
  const live = isLive(type, d) || workflowOf(type, d) === "approved";
  if (live) {
    if (opts.allowLiveWith && c.permissions.includes(opts.allowLiveWith as never)) return;
    throw forbidden("This item is already published. Ask a manager to change it.");
  }
  if (!own) throw forbidden("You can only edit your own drafts.");
}

function ref(type: ContentType, id: string) {
  return db().collection(COLLECTION_OF[type]).doc(id);
}

function titleOf(d: DocumentData): string {
  return String(d.title ?? d.caption ?? d.id ?? "");
}

function notifyTx(tx: Transaction, n: { recipientUid?: string | null; recipientRole?: string | null; title: string; body: string; link: string }) {
  const r = db().collection(COLLECTIONS.notifications).doc();
  tx.create(r, { id: r.id, recipientUid: n.recipientUid ?? null, recipientRole: n.recipientRole ?? null, title: n.title, body: n.body, link: n.link, read: false, createdAt: FieldValue.serverTimestamp() });
}

/** Fields that make a document live (or not) on the website, per type. */
function publishPatch(type: ContentType, d: DocumentData, published: boolean): Record<string, unknown> {
  switch (type) {
    case "refurbished":
      if (published) return { status: d.soldSaleId || d.status === "sold" ? "sold" : d.status === "reserved" ? "reserved" : "available" };
      if (d.soldSaleId || d.status === "sold") throw new AppError("BUSINESS_RULE", "This laptop is sold.", { expose: true });
      return { status: "hidden" };
    case "blog":
      return { status: published ? "PUBLISHED" : "ARCHIVED" };
    case "post":
      return { status: published ? "published" : "archived" };
    default:
      return { active: published };
  }
}

/** Author → manager: "please review". Notifies the admin and managers. */
export async function submitContent(ctx: CommandContext, input: z.output<typeof contentRefSchema>) {
  requireAuthor(ctx, input.type === "refurbished" ? ["inventory.manage"] : []);
  const actor = actorOf(ctx);
  const r = ref(input.type, input.id);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(r);
    if (!snap.exists || snap.get("deleted")) throw notFound(LABEL[input.type]);
    const d = snap.data()!;
    assertCanEdit(ctx, input.type, d);
    const wf = workflowOf(input.type, d);
    if (wf === "pending") return { id: r.id, workflow: "pending" as Workflow };
    if (wf === "approved") throw new AppError("BUSINESS_RULE", "This item is already approved.", { expose: true });
    tx.update(r, { workflow: "pending", submittedAt: FieldValue.serverTimestamp(), reviewNote: null, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    notifyTx(tx, { recipientRole: "admin", title: `${LABEL[input.type]} waiting for approval`, body: `${actor.name} submitted “${titleOf(d)}”.`, link: "/admin/content-review" });
    writeAudit(tx, { action: "content.submit", actor, targetType: input.type, targetId: r.id, summary: `Submitted ${LABEL[input.type].toLowerCase()} “${titleOf(d)}” for approval`, requestId: ctx.requestId });
    return { id: r.id, workflow: "pending" as Workflow };
  });
}

/** Manager / admin: approve (and publish) or reject with a note. The author is notified. */
export async function reviewContent(ctx: CommandContext, input: z.output<typeof reviewContentSchema>) {
  requirePublisher(ctx);
  const actor = actorOf(ctx);
  const r = ref(input.type, input.id);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(r);
    if (!snap.exists || snap.get("deleted")) throw notFound(LABEL[input.type]);
    const d = snap.data()!;
    const approve = input.decision === "approve";
    if (!approve && !input.note) throw new AppError("VALIDATION_FAILED", "Say what needs to change.", { expose: true, fieldErrors: { note: ["Say what needs to change."] } });
    const patch: Record<string, unknown> = {
      workflow: approve ? "approved" : "rejected",
      reviewedBy: actor.uid,
      reviewedByName: actor.name,
      reviewedAt: FieldValue.serverTimestamp(),
      reviewNote: input.note ?? null,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    };
    if (approve && input.publish !== false) Object.assign(patch, publishPatch(input.type, d, true), { publishedAt: FieldValue.serverTimestamp(), publishedBy: actor.uid });
    tx.update(r, patch);
    const author = (d.createdByUid ?? d.createdBy) as string | undefined;
    if (author && author !== actor.uid) {
      notifyTx(tx, {
        recipientUid: author,
        title: approve ? `Approved: ${titleOf(d)}` : `Changes needed: ${titleOf(d)}`,
        body: approve ? `${actor.name} approved your ${LABEL[input.type].toLowerCase()}${input.publish !== false ? " — it's live on the website now" : ""}.` : `${actor.name}: ${input.note}`,
        link: "/staff/content",
      });
    }
    writeAudit(tx, { action: approve ? "content.approve" : "content.reject", actor, targetType: input.type, targetId: r.id, summary: `${approve ? "Approved" : "Rejected"} ${LABEL[input.type].toLowerCase()} “${titleOf(d)}”${input.note ? `: ${input.note}` : ""}`, requestId: ctx.requestId });
    return { id: r.id, workflow: patch.workflow as Workflow };
  });
}

/** Manager / admin: put an approved item on the website or take it off (unpublish / archive). */
export async function setContentPublished(ctx: CommandContext, input: z.output<typeof setContentPublishedSchema>) {
  requirePublisher(ctx);
  const actor = actorOf(ctx);
  const r = ref(input.type, input.id);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(r);
    if (!snap.exists || snap.get("deleted")) throw notFound(LABEL[input.type]);
    const d = snap.data()!;
    const patch: Record<string, unknown> = { ...publishPatch(input.type, d, input.published), updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid };
    if (input.published) Object.assign(patch, { workflow: "approved", reviewedBy: d.reviewedBy ?? actor.uid, reviewedByName: d.reviewedByName ?? actor.name, reviewedAt: d.reviewedAt ?? FieldValue.serverTimestamp(), publishedAt: FieldValue.serverTimestamp(), publishedBy: actor.uid });
    tx.update(r, patch);
    writeAudit(tx, { action: input.published ? "content.publish" : "content.unpublish", actor, targetType: input.type, targetId: r.id, summary: `${input.published ? "Published" : "Unpublished"} ${LABEL[input.type].toLowerCase()} “${titleOf(d)}”`, requestId: ctx.requestId });
    return { id: r.id, published: input.published };
  });
}

export interface ContentRow {
  type: ContentType;
  id: string;
  title: string;
  subtitle: string | null;
  image: string | null;
  workflow: Workflow;
  live: boolean;
  createdByName: string | null;
  createdByUid: string | null;
  reviewedByName: string | null;
  reviewNote: string | null;
  updatedAtMs: number;
  submittedAtMs: number | null;
  publishedAtMs: number | null;
}

const ms = (v: unknown) => (v as { toMillis?: () => number } | null)?.toMillis?.() ?? null;

function toRow(type: ContentType, id: string, d: DocumentData): ContentRow {
  const image = type === "refurbished" ? ((d.images as string[] | undefined)?.[0] ?? null) : type === "blog" ? (d.coverImage ?? null) : type === "post" ? ((d.images as string[] | undefined)?.[0] ?? null) : (d.thumbnailPath ?? d.storagePath ?? null);
  const subtitle = type === "refurbished" ? `${d.brand ?? ""} ${d.model ?? ""}`.trim() : type === "instagram" ? (d.instagramUrl ?? null) : (d.category ?? null);
  return {
    type,
    id,
    title: titleOf({ ...d, id }),
    subtitle,
    image,
    workflow: workflowOf(type, d),
    live: isLive(type, d),
    createdByName: (d.createdByName as string | undefined) ?? (d.authorName as string | undefined) ?? null,
    createdByUid: (d.createdByUid as string | undefined) ?? (d.createdBy as string | undefined) ?? null,
    reviewedByName: (d.reviewedByName as string | undefined) ?? null,
    reviewNote: (d.reviewNote as string | undefined) ?? null,
    updatedAtMs: ms(d.updatedAt) ?? ms(d.createdAt) ?? 0,
    submittedAtMs: ms(d.submittedAt),
    publishedAtMs: ms(d.publishedAt),
  };
}

/**
 * Content list for the Content and Review pages. scope "mine": what I created; "pending": waiting
 * for approval (managers/admin only); "all": everything (managers/admin only).
 */
export async function listContent(ctx: CommandContext, input: z.output<typeof listContentSchema>) {
  requireAuthor(ctx, ["inventory.manage"]);
  if (input.scope !== "mine") requirePublisher(ctx);
  const uid = ctx.caller!.uid;
  const types = input.type ? [input.type] : CONTENT_TYPES;
  const out: ContentRow[] = [];
  const readMedia = types.includes("gallery") || types.includes("instagram");
  const fetches: Promise<void>[] = [];
  const add = (type: ContentType | "media", q: FirebaseFirestore.Query) =>
    fetches.push(
      q.get().then((s) => {
        for (const doc of s.docs) {
          const d = doc.data();
          if (d.deleted) continue;
          const t: ContentType = type === "media" ? (d.type === "instagram" ? "instagram" : "gallery") : type;
          if (!types.includes(t)) continue;
          out.push(toRow(t, doc.id, d));
        }
      }),
    );
  const base = (c: string) => {
    const col = db().collection(c);
    if (input.scope === "pending") return col.where("workflow", "==", "pending").limit(200);
    if (input.scope === "mine") return col.where("createdByUid", "==", uid).limit(200);
    return col.limit(500);
  };
  for (const t of types) if (t !== "gallery" && t !== "instagram") add(t, base(COLLECTION_OF[t]));
  if (readMedia) add("media", base(COLLECTIONS.mediaItems));
  await Promise.all(fetches);
  out.sort((a, b) => (b.submittedAtMs ?? b.updatedAtMs) - (a.submittedAtMs ?? a.updatedAtMs));
  return { rows: out, canPublish: isPublisher(ctx) };
}
