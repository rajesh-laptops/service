import { COLLECTIONS } from "@lsc/constants";
import type { GoogleReviewDoc } from "@lsc/shared-types";
import { z } from "@lsc/validation";
import { FieldValue, type Timestamp } from "firebase-admin/firestore";
import historical from "../data/historical-reviews.json";
import { writeAuditNow } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { explainGoogleError, gbpAccessToken, gbpDiagnostics, gbpRedirectUri, resolveGbpConfig } from "./gbp";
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

export interface PublicReviewSummary {
  count: number;
  rated: number;
  average: number | null;
  /** Reviews per star, index 0 = 1★ … 4 = 5★. */
  distribution: [number, number, number, number, number];
}

export function summarizeReviews(list: PublicReview[]): PublicReviewSummary {
  const rated = list.filter((r) => typeof r.rating === "number");
  const distribution: PublicReviewSummary["distribution"] = [0, 0, 0, 0, 0];
  for (const r of rated) if (r.rating! >= 1 && r.rating! <= 5) distribution[r.rating! - 1] = (distribution[r.rating! - 1] ?? 0) + 1;
  const average = rated.length ? Math.round((rated.reduce((s, r) => s + (r.rating ?? 0), 0) / rated.length) * 10) / 10 : null;
  return { count: list.length, rated: rated.length, average, distribution };
}

/**
 * Website Google reviews. Once reviews have been synced from Google Business Profile, ONLY those
 * are shown (they are the complete, current set — no duplicates with the old import). Before the
 * first sync, the reviews imported from the owner's Google export are shown instead.
 */
type PublicReviewsResult = {
  reviews: PublicReview[];
  source: "google" | "database" | "historical";
  summary: PublicReviewSummary;
  lastSyncedAt?: string | null;
};
let memo: { at: number; value: Promise<PublicReviewsResult> } | null = null;
const MEMO_MS = 60_000;

/** Clears the short server cache after a sync or moderation change. */
export function clearPublicReviewsCache() {
  memo = null;
}

/** Cached for 60 s per server instance: every open home page refreshes reviews, and each read scans the collection. */
export function listPublicReviews(): Promise<PublicReviewsResult> {
  if (memo && Date.now() - memo.at < MEMO_MS) return memo.value;
  const value = loadPublicReviews();
  memo = { at: Date.now(), value };
  value.catch(() => {
    if (memo?.value === value) memo = null;
  });
  return value;
}

async function loadPublicReviews(): Promise<PublicReviewsResult> {
  let list: PublicReview[] = [];
  let source: "google" | "database" | "historical" = "historical";
  let lastSyncedAt: string | null = null;
  if (isAdminConfigured()) {
    try {
      const [snap, statusSnap] = await Promise.all([
        reviews().where("hidden", "==", false).limit(2000).get(),
        statusRef().get().catch(() => null),
      ]);
      const statusData = statusSnap?.data() as { lastSuccessAt?: Timestamp | string | null } | undefined;
      if (statusData?.lastSuccessAt) {
        lastSyncedAt =
          typeof statusData.lastSuccessAt === "string"
            ? statusData.lastSuccessAt
            : typeof (statusData.lastSuccessAt as Timestamp).toDate === "function"
              ? (statusData.lastSuccessAt as Timestamp).toDate().toISOString()
              : null;
      }
      const all = snap.docs.map((d) => {
        const r = d.data() as GoogleReviewDoc;
        return { id: d.id, reviewerName: r.reviewerName, rating: r.rating, text: r.text, dateLabel: r.dateLabel, publishedAt: r.publishedAt, ownerReply: r.ownerReply, source: r.source };
      });
      const synced = all.filter((r) => r.source === "google_business_profile");
      list = synced.length ? synced : all;
      if (synced.length) source = "google";
      else if (list.length) source = "database";
    } catch {
      list = [];
    }
  }
  if (!list.length) list = historicalReviews();
  list.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  return { reviews: list, source, summary: summarizeReviews(list), lastSyncedAt };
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
  clearPublicReviewsCache();
  await writeAuditNow({ action: "reviews.import_historical", actor: actorOf(ctx), targetType: "reviews", targetId: "historical", summary: `Imported ${created} of ${items.length} historical reviews`, requestId: ctx.requestId });
  return { total: items.length, created };
}

export async function setReviewHidden(ctx: CommandContext, input: z.output<typeof setReviewHiddenSchema>) {
  const ref = reviews().doc(input.reviewId);
  const snap = await ref.get();
  if (!snap.exists) throw new AppError("NOT_FOUND", "Review not found.");
  await ref.update({ hidden: input.hidden, updatedAt: FieldValue.serverTimestamp() });
  clearPublicReviewsCache();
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
      ? "Google is not set up for this website yet. Please contact your website developer."
      : !cfg.connected
        ? "Click “Connect Google” to show your Google reviews on the website."
        : "Choose which business location to sync.";
    await statusRef().set({ lastError: why }, { merge: true });
    throw new AppError("NOT_CONFIGURED", why, { expose: true });
  }
  try {
    const access_token = await gbpAccessToken(cfg, fetcher);
    let pageToken: string | undefined;
    let count = 0;
    let googleAverageRating: number | null = null;
    let googleTotalReviewCount: number | null = null;
    const seen = new Set<string>();
    do {
      const url = new URL(`https://mybusiness.googleapis.com/v4/accounts/${cfg.accountId}/locations/${cfg.locationId}/reviews`);
      url.searchParams.set("pageSize", "50");
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const res = await fetchWithRetry(fetcher, url, { headers: { Authorization: `Bearer ${access_token}` } });
      if (!res.ok) throw new GoogleApiError(res.status, explainGoogleError(res.status, await res.text().catch(() => "")));
      const page = (await res.json()) as {
        reviews?: GbpReview[];
        averageRating?: number;
        totalReviewCount?: number;
        nextPageToken?: string;
      };
      if (typeof page.averageRating === "number" && Number.isFinite(page.averageRating)) {
        googleAverageRating = Math.round(page.averageRating * 10) / 10;
      }
      if (typeof page.totalReviewCount === "number" && Number.isFinite(page.totalReviewCount)) {
        googleTotalReviewCount = page.totalReviewCount;
      }
      const pageReviews = page.reviews ?? [];
      if (pageReviews.length > 0) {
        const batch = db().batch();
        for (const r of pageReviews) {
          const id = `gbp_${r.reviewId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 100)}`;
          seen.add(id);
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
              removedOnGoogle: false,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
          count++;
        }
        await batch.commit();
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
    // New reviews are visible; reviews deleted on Google are hidden; ones that came back are shown again.
    // Chunk updates into batches of 400 so locations with >500 reviews never hit Firestore's 500-op batch cap.
    const existing = await reviews().where("source", "==", "google_business_profile").get();
    type ReviewDocRef = (typeof existing.docs)[number]["ref"];
    const pendingOps: Array<{ ref: ReviewDocRef; data: Record<string, unknown> }> = [];
    let removed = 0;
    for (const d of existing.docs) {
      if (!seen.has(d.id)) {
        if (!d.get("removedOnGoogle")) {
          pendingOps.push({ ref: d.ref, data: { removedOnGoogle: true, hidden: true, hiddenReason: "removed_on_google", updatedAt: FieldValue.serverTimestamp() } });
          removed++;
        }
      } else if (typeof d.get("hidden") !== "boolean" || d.get("hiddenReason") === "removed_on_google") {
        pendingOps.push({ ref: d.ref, data: { hidden: false, hiddenReason: null } });
      }
    }
    for (let i = 0; i < pendingOps.length; i += 400) {
      const fix = db().batch();
      for (const op of pendingOps.slice(i, i + 400)) fix.update(op.ref, op.data);
      await fix.commit();
    }
    clearPublicReviewsCache();
    await statusRef().set(
      {
        lastSuccessAt: FieldValue.serverTimestamp(),
        lastError: null,
        needsReconnect: false,
        imported: count,
        removed,
        ...(googleAverageRating !== null ? { googleAverageRating } : {}),
        ...(googleTotalReviewCount !== null ? { googleTotalReviewCount } : {}),
      },
      { merge: true },
    );
    if (ctx) await writeAuditNow({ action: "reviews.sync", actor: actorOf(ctx), targetType: "reviews", targetId: "gbp", summary: `Synced ${count} reviews from Google Business Profile${removed ? ` (${removed} removed on Google)` : ""}`, requestId: ctx.requestId });
    return { synced: count, removed };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = error instanceof GoogleApiError ? error.status : null;
    // Expired / revoked access needs the owner to connect again; say so on the Reviews screen.
    const needsReconnect = /expired or was removed|rejected the access token|Connect Google/.test(message) || status === 401;
    await statusRef().set({ lastError: message, needsReconnect }, { merge: true });
    throw new AppError("INTERNAL", `Google review sync failed: ${message}`, { cause: error, expose: true });
  }
}

class GoogleApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Retries Google's temporary failures (429 / 5xx / network) twice with back-off; others fail at once. */
export async function fetchWithRetry(fetcher: typeof fetch, url: URL | string, init: RequestInit, delays = [600, 1800]): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetcher(url, init);
      if ((res.status === 429 || res.status >= 500) && attempt < delays.length) {
        await new Promise((r) => setTimeout(r, delays[attempt]));
        continue;
      }
      return res;
    } catch (e) {
      if (attempt >= delays.length) throw e;
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
  }
}

export async function getReviewSyncStatus() {
  const snap = await statusRef().get();
  const d = snap.data() as { lastAttemptAt?: Timestamp; lastSuccessAt?: Timestamp; lastError?: string | null; imported?: number; removed?: number; needsReconnect?: boolean } | undefined;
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
    removed: d?.removed ?? 0,
    needsReconnect: !!d?.needsReconnect,
    historicalCount: (historical as unknown[]).length,
    diagnostics: gbpDiagnostics(),
  };
}
