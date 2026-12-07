import { COLLECTIONS } from "@lsc/constants";
import type { GoogleReviewDoc } from "@lsc/shared-types";
import { z } from "@lsc/validation";
import { FieldValue, type Timestamp } from "firebase-admin/firestore";
import historical from "../data/historical-reviews.json";
import { writeAuditNow } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { explainGoogleError, gbpAccessToken, gbpRedirectUri, resolveGbpConfig } from "./gbp";
import { AppError } from "../errors";
import { db, isAdminConfigured } from "../firebase";
import { reviewFingerprint, type ParsedReview } from "./parse";

export const setReviewHiddenSchema = z.object({ reviewId: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/), hidden: z.boolean() });

const reviews = () => db().collection(COLLECTIONS.googleReviews);
const statusRef = () => db().collection(COLLECTIONS.reviewSync).doc("status");

export interface PublicReview {
  id: string;
  reviewerName: string;
  rating: number | null;
  text: string | null;
  dateLabel: string | null;
  publishedAt: string | null;
  ownerReply: { text: string; dateLabel: string | null } | null;
  source: GoogleReviewDoc["source"];
}

/** Reviews committed from the supplied PDF (see scripts/import-reviews.ts). */
export function historicalReviews(): PublicReview[] {
  return (historical as ParsedReview[]).map((r) => ({ id: r.fingerprint, reviewerName: r.reviewerName, rating: r.rating, text: r.text, dateLabel: r.dateLabel, publishedAt: null, ownerReply: r.ownerReply, source: "historical_import" as const }));
}

/**
 * Website reviews: live/imported reviews from Firestore (minus hidden ones). When the database has
 * none or is unreachable, falls back to the committed historical import.
 */
export async function listPublicReviews(): Promise<{ reviews: PublicReview[]; source: "database" | "historical"; summary: { count: number; rated: number; average: number | null } }> {
  let list: PublicReview[] = [];
  let source: "database" | "historical" = "historical";
  if (isAdminConfigured()) {
    try {
      const snap = await reviews().where("hidden", "==", false).limit(1000).get();
      list = snap.docs.map((d) => {
        const r = d.data() as GoogleReviewDoc;
        return { id: d.id, reviewerName: r.reviewerName, rating: r.rating, text: r.text, dateLabel: r.dateLabel, publishedAt: r.publishedAt, ownerReply: r.ownerReply, source: r.source };
      });
      if (list.length) source = "database";
    } catch {
      list = [];
    }
  }
  if (!list.length) list = historicalReviews();
  list.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  const rated = list.filter((r) => typeof r.rating === "number");
  const average = rated.length ? Math.round((rated.reduce((s, r) => s + (r.rating ?? 0), 0) / rated.length) * 10) / 10 : null;
  return { reviews: list, source, summary: { count: list.length, rated: rated.length, average } };
}

/** Copies the committed historical reviews into Firestore, keeping existing moderation flags. */
export async function importHistoricalReviews(ctx: CommandContext) {
  const items = historical as ParsedReview[];
  let created = 0;
  for (let i = 0; i < items.length; i += 400) {
    const batch = db().batch();
    const chunk = items.slice(i, i + 400);
    const existing = await db().getAll(...chunk.map((r) => reviews().doc(r.fingerprint)));
    chunk.forEach((r, k) => {
      if (existing[k]?.exists) return;
      created++;
      batch.set(reviews().doc(r.fingerprint), { id: r.fingerprint, source: "historical_import", reviewerName: r.reviewerName, rating: r.rating, text: r.text, dateLabel: r.dateLabel, publishedAt: null, ownerReply: r.ownerReply, hidden: false, fingerprint: r.fingerprint, updatedAt: FieldValue.serverTimestamp() });
    });
    await batch.commit();
  }
  await writeAuditNow({ action: "reviews.import_historical", actor: actorOf(ctx), targetType: "reviews", targetId: "historical", summary: `Imported ${created} of ${items.length} historical reviews`, requestId: ctx.requestId });
  return { total: items.length, created };
}

export async function setReviewHidden(ctx: CommandContext, input: z.output<typeof setReviewHiddenSchema>) {
  const ref = reviews().doc(input.reviewId);
  const snap = await ref.get();
  if (!snap.exists) throw new AppError("NOT_FOUND", "Review not found.");
  await ref.update({ hidden: input.hidden, updatedAt: FieldValue.serverTimestamp() });
  await writeAuditNow({ action: input.hidden ? "reviews.hide" : "reviews.show", actor: actorOf(ctx), targetType: "review", targetId: input.reviewId, summary: `${snap.get("reviewerName")}`, requestId: ctx.requestId });
  return { reviewId: input.reviewId, hidden: input.hidden };
}

/* ----------------------- Google Business Profile API sync ---------------------- */

/** Synchronous view of the environment-only configuration (kept for health checks and tests). */
export function gbpConfig(env: Record<string, string | undefined> = process.env) {
  const c = {
    clientId: env.GBP_CLIENT_ID || null,
    clientSecret: env.GBP_CLIENT_SECRET || null,
    refreshToken: env.GBP_REFRESH_TOKEN || null,
    accountId: env.GBP_ACCOUNT_ID || null,
    locationId: env.GBP_LOCATION_ID || null,
  };
  return { ...c, configured: Object.values(c).every(Boolean) };
}

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

interface GbpReview {
  reviewId: string;
  reviewer?: { displayName?: string; isAnonymous?: boolean };
  starRating?: string;
  comment?: string;
  createTime?: string;
  updateTime?: string;
  reviewReply?: { comment?: string; updateTime?: string };
}

/** Pulls all reviews for the configured location (OAuth refresh token of the profile owner/manager). */
export async function syncGoogleReviews(ctx: CommandContext | null, fetcher: typeof fetch = fetch) {
  const cfg = await resolveGbpConfig();
  await statusRef().set({ lastAttemptAt: FieldValue.serverTimestamp(), configured: cfg.configured }, { merge: true });
  if (!cfg.configured) {
    const why = !cfg.clientConfigured
      ? "Add GBP_CLIENT_ID and GBP_CLIENT_SECRET in Vercel, then click “Connect Google”."
      : !cfg.connected
        ? "Click “Connect Google” to authorise access to your Business Profile."
        : "Choose which business location to sync.";
    await statusRef().set({ lastError: why }, { merge: true });
    throw new AppError("NOT_CONFIGURED", why, { expose: true });
  }
  try {
    const access_token = await gbpAccessToken(cfg, fetcher);
    let pageToken: string | undefined;
    let count = 0;
    do {
      const url = new URL(`https://mybusiness.googleapis.com/v4/accounts/${cfg.accountId}/locations/${cfg.locationId}/reviews`);
      url.searchParams.set("pageSize", "50");
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const res = await fetcher(url, { headers: { Authorization: `Bearer ${access_token}` } });
      if (!res.ok) throw new Error(explainGoogleError(res.status, await res.text().catch(() => "")));
      const page = (await res.json()) as { reviews?: GbpReview[]; nextPageToken?: string };
      const batch = db().batch();
      for (const r of page.reviews ?? []) {
        const id = `gbp_${r.reviewId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 100)}`;
        const name = r.reviewer?.isAnonymous ? "Google user" : (r.reviewer?.displayName ?? "Google user");
        batch.set(
          reviews().doc(id),
          {
            id,
            source: "google_business_profile",
            reviewerName: name,
            rating: r.starRating && STARS[r.starRating] ? STARS[r.starRating] : null,
            text: r.comment ?? null,
            dateLabel: null,
            publishedAt: r.createTime ?? null,
            ownerReply: r.reviewReply?.comment ? { text: r.reviewReply.comment, dateLabel: r.reviewReply.updateTime ?? null } : null,
            fingerprint: reviewFingerprint(name, r.comment ?? null),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
        count++;
      }
      await batch.commit();
      pageToken = page.nextPageToken;
    } while (pageToken);
    // New documents default to visible.
    const missingFlag = await reviews().where("source", "==", "google_business_profile").get();
    const fix = db().batch();
    missingFlag.docs.filter((d) => typeof d.get("hidden") !== "boolean").forEach((d) => fix.update(d.ref, { hidden: false }));
    await fix.commit();
    await statusRef().set({ lastSuccessAt: FieldValue.serverTimestamp(), lastError: null, imported: count }, { merge: true });
    if (ctx) await writeAuditNow({ action: "reviews.sync", actor: actorOf(ctx), targetType: "reviews", targetId: "gbp", summary: `Synced ${count} reviews from Google Business Profile`, requestId: ctx.requestId });
    return { synced: count };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await statusRef().set({ lastError: message }, { merge: true });
    throw new AppError("INTERNAL", `Google review sync failed: ${message}`, { cause: error, expose: true });
  }
}

export async function getReviewSyncStatus() {
  const snap = await statusRef().get();
  const d = snap.data() as { lastAttemptAt?: Timestamp; lastSuccessAt?: Timestamp; lastError?: string | null; imported?: number } | undefined;
  const cfg = await resolveGbpConfig();
  return {
    configured: cfg.configured,
    clientConfigured: cfg.clientConfigured,
    connected: cfg.connected,
    source: cfg.source,
    locationTitle: cfg.locationTitle ?? (cfg.locationId ? `Location ${cfg.locationId}` : null),
    redirectUri: gbpRedirectUri(),
    lastAttemptAt: d?.lastAttemptAt?.toDate().toISOString() ?? null,
    lastSuccessAt: d?.lastSuccessAt?.toDate().toISOString() ?? null,
    lastError: d?.lastError ?? null,
    imported: d?.imported ?? 0,
    historicalCount: (historical as unknown[]).length,
  };
}
