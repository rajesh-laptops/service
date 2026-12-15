/**
 * Website content: customer-submitted reviews (moderated, never shown as Google reviews) and the blog.
 */
import { COLLECTIONS } from "@lsc/constants";
import type { BlogPostDoc, CustomerReviewDoc } from "@lsc/shared-types";
import type { blogPostRefSchema, moderateCustomerReviewSchema, saveBlogPostSchema, setBlogPostStatusSchema, submitCustomerReviewSchema, z } from "@lsc/validation";
import { FieldValue, type Timestamp } from "firebase-admin/firestore";
import { assertCanEdit, newWorkflowFields, requireAuthor, requirePublisher } from "./content-workflow";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { deterministicId, sha256 } from "../crypto";
import { AppError, notFound } from "../errors";
import { db } from "../firebase";
import { notifyInApp } from "../notifications/outbox";
import { enforceRateLimit } from "../ratelimit";

/* ------------------------------ customer reviews ---------------------------- */

const reviews = () => db().collection(COLLECTIONS.customerReviews);

/**
 * Why a review is held for the admin instead of being published straight away. Links, contact
 * details and obvious spam are the usual signs of advertising rather than a genuine customer.
 */
export function reviewHoldReason(name: string, message: string): string | null {
  const text = `${name} ${message}`;
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(text)) return "contains an email address";
  if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|in|net|org|io|xyz|ru|cn|info|biz|top|link)\b)/i.test(text)) return "contains a link";
  if (/(?:\+?\d[\s-]?){8,}/.test(text)) return "contains a phone number";
  if (/(.)\1{7,}/.test(message)) return "repeated characters";
  const letters = message.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 20 && letters === letters.toUpperCase()) return "all capitals";
  const words = message.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length >= 6 && new Set(words).size / words.length < 0.35) return "repeated words";
  return null;
}

/** Normalised text used to block the same review being posted twice (any visitor). */
const reviewFingerprint = (message: string) => sha256(message.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim()).slice(0, 40);

export async function submitCustomerReview(ctx: CommandContext, input: z.output<typeof submitCustomerReviewSchema>) {
  if (input.website) return { received: true, published: false }; // honeypot filled: silently drop bot traffic
  const ip = ctx.ip ?? "unknown";
  const ref = reviews().doc(deterministicId("crev", ip, input.clientRequestId));
  // A retry of the same submission (double-click, flaky network) returns the first result.
  const existing = await ref.get();
  if (existing.exists) return { received: true, published: existing.get("status") === "APPROVED", review: existing.get("status") === "APPROVED" ? publicReview(existing.id, existing.data() as CustomerReviewDoc) : null };
  await enforceRateLimit("review:ip", ip, 3, 3600);
  await enforceRateLimit("review:ip:day", ip, 5, 86_400);
  const fpRef = db().collection("customerReviewFingerprints").doc(reviewFingerprint(input.message));
  const hold = reviewHoldReason(input.name, input.message);
  const status = hold ? "PENDING" : "APPROVED";
  const result = await db().runTransaction(async (tx) => {
    const [snap, fp] = await Promise.all([tx.get(ref), tx.get(fpRef)]);
    if (snap.exists) return { published: snap.get("status") === "APPROVED" };
    if (fp.exists) throw new AppError("CONFLICT", "This review has already been submitted. Thank you!", { rule: "DUPLICATE_REVIEW", expose: true, fieldErrors: { message: ["This review has already been submitted."] } });
    tx.create(ref, { id: ref.id, name: input.name, rating: input.rating, message: input.message, status, holdReason: hold, autoPublished: !hold, moderatedBy: null, moderatedAt: null, createdAt: FieldValue.serverTimestamp() });
    tx.create(fpRef, { reviewId: ref.id, createdAt: FieldValue.serverTimestamp() });
    notifyInApp(tx, hold
      ? { recipientRole: "admin", title: `New website review (${input.rating}★) awaiting approval`, body: `${input.name}: ${input.message.slice(0, 120)} — held because it ${hold}.`, link: "/admin/reviews" }
      : { recipientRole: "admin", title: `New website review published (${input.rating}★)`, body: `${input.name}: ${input.message.slice(0, 120)}`, link: "/admin/reviews" });
    return { published: !hold };
  });
  return { received: true, published: result.published, review: result.published ? { id: ref.id, name: input.name, rating: input.rating, message: input.message, createdAtMs: Date.now() } : null };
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

function publicReview(id: string, r: CustomerReviewDoc): PublicCustomerReview {
  return { id, name: r.name, rating: r.rating, message: r.message, createdAtMs: (r.createdAt as Timestamp | null)?.toMillis?.() ?? null };
}

/** Approved website reviews only, newest first. */
export async function listApprovedCustomerReviews(limit = 60): Promise<PublicCustomerReview[]> {
  try {
    const snap = await reviews().where("status", "==", "APPROVED").orderBy("createdAt", "desc").limit(limit).get();
    return snap.docs.map((d) => publicReview(d.id, d.data() as CustomerReviewDoc));
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_CONFIGURED") return [];
    throw error;
  }
}

export interface CustomerReviewSummary {
  count: number;
  average: number | null;
  /** Number of reviews per star, index 0 = 1★ … 4 = 5★. */
  distribution: [number, number, number, number, number];
}

const EMPTY_REVIEW_SUMMARY: CustomerReviewSummary = { count: 0, average: null, distribution: [0, 0, 0, 0, 0] };

/** Exact totals over ALL published website reviews (Firestore aggregation, not a sample). */
export async function getCustomerReviewSummary(): Promise<CustomerReviewSummary> {
  let approved;
  try {
    approved = reviews().where("status", "==", "APPROVED");
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_CONFIGURED") return EMPTY_REVIEW_SUMMARY;
    throw error;
  }
  const make = (distribution: number[]): CustomerReviewSummary => {
    const count = distribution.reduce((a, b) => a + b, 0);
    const sum = distribution.reduce((a, c, i) => a + c * (i + 1), 0);
    return { count, average: count ? Math.round((sum / count) * 10) / 10 : null, distribution: distribution as CustomerReviewSummary["distribution"] };
  };
  try {
    const stars = await Promise.all([1, 2, 3, 4, 5].map((n) => approved.where("rating", "==", n).count().get()));
    return make(stars.map((x) => x.data().count));
  } catch {
    // Exact fallback if an aggregation is unavailable: read every published rating.
    const snap = await approved.select("rating").get();
    const dist = [0, 0, 0, 0, 0];
    for (const d of snap.docs) {
      const r = Number(d.get("rating"));
      if (r >= 1 && r <= 5) dist[r - 1]! += 1;
    }
    return make(dist);
  }
}

/* ------------------------------------ blog ---------------------------------- */

const posts = () => db().collection(COLLECTIONS.blogPosts);

/** Create or update a post. Slugs are unique; a published post stays published when edited. */
export async function saveBlogPost(ctx: CommandContext, input: z.output<typeof saveBlogPostSchema>) {
  requireAuthor(ctx);
  const actor = actorOf(ctx);
  const clash = await posts().where("slug", "==", input.slug).limit(2).get();
  if (clash.docs.some((d) => d.id !== input.postId)) {
    throw new AppError("CONFLICT", "Another post already uses this URL slug.", { fieldErrors: { slug: ["validation.slugTaken"] } });
  }
  const ref = input.postId ? posts().doc(input.postId) : posts().doc();
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (input.postId && !snap.exists) throw notFound("Post");
    if (snap.exists) assertCanEdit(ctx, "blog", snap.data()!);
    const { postId: _ignored, ...data } = input;
    const fields = { ...data, coverAlt: data.coverAlt ?? null, seoTitle: data.seoTitle ?? null, seoDescription: data.seoDescription ?? null, tags: [...new Set(data.tags)], updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid };
    if (snap.exists) tx.update(ref, { ...fields, ...(snap.get("workflow") === "rejected" ? { workflow: "draft" } : {}) });
    else tx.create(ref, { ...fields, id: ref.id, status: "DRAFT", authorName: actor.name, createdAt: FieldValue.serverTimestamp(), ...newWorkflowFields(ctx, false) });
    writeAudit(tx, { action: snap.exists ? "blog.update" : "blog.create", actor, targetType: "blogPost", targetId: ref.id, summary: input.title, requestId: ctx.requestId });
    return { postId: ref.id };
  });
}

export async function setBlogPostStatus(ctx: CommandContext, input: z.output<typeof setBlogPostStatusSchema>) {
  requirePublisher(ctx);
  const actor = actorOf(ctx);
  const ref = posts().doc(input.postId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Post");
    const publish = input.status === "PUBLISHED";
    tx.update(ref, { status: input.status, ...(publish ? { workflow: "approved", publishedBy: actor.uid, ...(!snap.get("publishedAt") ? { publishedAt: FieldValue.serverTimestamp() } : {}) } : {}), updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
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
