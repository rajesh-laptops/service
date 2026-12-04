/**
 * Website content: customer-submitted reviews (moderated, never shown as Google reviews) and the blog.
 */
import { COLLECTIONS } from "@lsc/constants";
import type { BlogPostDoc, CustomerReviewDoc } from "@lsc/shared-types";
import type { blogPostRefSchema, moderateCustomerReviewSchema, saveBlogPostSchema, setBlogPostStatusSchema, submitCustomerReviewSchema, z } from "@lsc/validation";
import { FieldValue, type Timestamp } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { deterministicId } from "../crypto";
import { AppError, notFound } from "../errors";
import { db } from "../firebase";
import { notifyInApp } from "../notifications/outbox";
import { enforceRateLimit } from "../ratelimit";

/* ------------------------------ customer reviews ---------------------------- */

const reviews = () => db().collection(COLLECTIONS.customerReviews);

export async function submitCustomerReview(ctx: CommandContext, input: z.output<typeof submitCustomerReviewSchema>) {
  if (input.website) return { received: true }; // honeypot filled: silently drop bot traffic
  await enforceRateLimit("review:ip", ctx.ip ?? "unknown", 3, 3600);
  const ref = reviews().doc(deterministicId("crev", ctx.ip ?? "unknown", input.clientRequestId));
  await db().runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) return;
    tx.create(ref, { id: ref.id, name: input.name, rating: input.rating, message: input.message, status: "PENDING", moderatedBy: null, moderatedAt: null, createdAt: FieldValue.serverTimestamp() });
    notifyInApp(tx, { recipientRole: "admin", title: `New website review (${input.rating}★) awaiting approval`, body: `${input.name}: ${input.message.slice(0, 120)}`, link: "/admin/reviews" });
  });
  return { received: true };
}

export async function moderateCustomerReview(ctx: CommandContext, input: z.output<typeof moderateCustomerReviewSchema>) {
  const actor = actorOf(ctx);
  const ref = reviews().doc(input.reviewId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Review");
    const before = snap.get("status") as string;
    tx.update(ref, { status: input.status, moderatedBy: actor, moderatedAt: FieldValue.serverTimestamp() });
    writeAudit(tx, { action: "customerReview.moderate", actor, targetType: "customerReview", targetId: ref.id, summary: `${snap.get("name")} → ${input.status}`, before: { status: before }, after: { status: input.status }, requestId: ctx.requestId });
    return { reviewId: ref.id, status: input.status };
  });
}

export interface PublicCustomerReview {
  id: string;
  name: string;
  rating: number;
  message: string;
  createdAtMs: number | null;
}

/** Approved website reviews only, newest first. */
export async function listApprovedCustomerReviews(limit = 60): Promise<PublicCustomerReview[]> {
  const snap = await reviews().where("status", "==", "APPROVED").orderBy("createdAt", "desc").limit(limit).get();
  return snap.docs.map((d) => {
    const r = d.data() as CustomerReviewDoc;
    return { id: d.id, name: r.name, rating: r.rating, message: r.message, createdAtMs: (r.createdAt as Timestamp | null)?.toMillis?.() ?? null };
  });
}

/* ------------------------------------ blog ---------------------------------- */

const posts = () => db().collection(COLLECTIONS.blogPosts);

/** Create or update a post. Slugs are unique; a published post stays published when edited. */
export async function saveBlogPost(ctx: CommandContext, input: z.output<typeof saveBlogPostSchema>) {
  const actor = actorOf(ctx);
  const clash = await posts().where("slug", "==", input.slug).limit(2).get();
  if (clash.docs.some((d) => d.id !== input.postId)) {
    throw new AppError("CONFLICT", "Another post already uses this URL slug.", { fieldErrors: { slug: ["validation.slugTaken"] } });
  }
  const ref = input.postId ? posts().doc(input.postId) : posts().doc();
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (input.postId && !snap.exists) throw notFound("Post");
    const { postId: _ignored, ...data } = input;
    const fields = { ...data, coverAlt: data.coverAlt ?? null, seoTitle: data.seoTitle ?? null, seoDescription: data.seoDescription ?? null, tags: [...new Set(data.tags)], updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid };
    if (snap.exists) tx.update(ref, fields);
    else tx.create(ref, { ...fields, id: ref.id, status: "DRAFT", publishedAt: null, authorName: actor.name, createdAt: FieldValue.serverTimestamp() });
    writeAudit(tx, { action: snap.exists ? "blog.update" : "blog.create", actor, targetType: "blogPost", targetId: ref.id, summary: input.title, requestId: ctx.requestId });
    return { postId: ref.id };
  });
}

export async function setBlogPostStatus(ctx: CommandContext, input: z.output<typeof setBlogPostStatusSchema>) {
  const actor = actorOf(ctx);
  const ref = posts().doc(input.postId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Post");
    const publish = input.status === "PUBLISHED";
    tx.update(ref, { status: input.status, ...(publish && !snap.get("publishedAt") ? { publishedAt: FieldValue.serverTimestamp() } : {}), updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    writeAudit(tx, { action: publish ? "blog.publish" : "blog.unpublish", actor, targetType: "blogPost", targetId: ref.id, summary: String(snap.get("title")), requestId: ctx.requestId });
    return { postId: ref.id, status: input.status };
  });
}

/** Permanent delete (admin only). The audit log keeps the title and slug. */
export async function deleteBlogPost(ctx: CommandContext, input: z.output<typeof blogPostRefSchema>) {
  const actor = actorOf(ctx);
  const ref = posts().doc(input.postId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Post");
    tx.delete(ref);
    writeAudit(tx, { action: "blog.delete", actor, targetType: "blogPost", targetId: ref.id, summary: `${snap.get("title")} (/${snap.get("slug")})`, requestId: ctx.requestId });
    return { postId: ref.id, deleted: true };
  });
}

export type PublicBlogPost = Omit<BlogPostDoc, "createdAt" | "updatedAt" | "publishedAt" | "updatedBy" | "status"> & { publishedAtMs: number; updatedAtMs: number };

function toPublicPost(d: BlogPostDoc): PublicBlogPost {
  return {
    id: d.id,
    title: d.title,
    slug: d.slug,
    excerpt: d.excerpt,
    content: d.content,
    coverImage: d.coverImage,
    coverAlt: d.coverAlt,
    category: d.category,
    tags: d.tags ?? [],
    seoTitle: d.seoTitle,
    seoDescription: d.seoDescription,
    authorName: d.authorName,
    publishedAtMs: (d.publishedAt as Timestamp | null)?.toMillis?.() ?? 0,
    updatedAtMs: (d.updatedAt as Timestamp | null)?.toMillis?.() ?? 0,
  };
}

/** Published posts only, newest first (bounded; the blog is filtered in memory). */
export async function listPublishedPosts(limit = 300): Promise<PublicBlogPost[]> {
  const snap = await posts().where("status", "==", "PUBLISHED").orderBy("publishedAt", "desc").limit(limit).get();
  return snap.docs.map((d) => toPublicPost(d.data() as BlogPostDoc));
}

export async function getPublishedPost(slug: string): Promise<PublicBlogPost | null> {
  const snap = await posts().where("slug", "==", slug).limit(1).get();
  const d = snap.docs[0]?.data() as BlogPostDoc | undefined;
  return d && d.status === "PUBLISHED" ? toPublicPost(d) : null;
}
