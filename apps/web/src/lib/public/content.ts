import "server-only";
import { cache } from "react";
import { getCustomerReviewSummary, isAdminConfigured, listApprovedCustomerReviews, listPublicMedia, listPublicRefurbished, listPublicReviews, type CustomerReviewSummary, type PublicCustomerReview } from "@lsc/server";
import { createLogger } from "@/lib/logging";
import { getOrFetchPublic } from "./cache";

const log = createLogger("public-content");

export type PublicReviews = Awaited<ReturnType<typeof listPublicReviews>>;
export type PublicRefurbished = Awaited<ReturnType<typeof listPublicRefurbished>>;
export type PublicMedia = Awaited<ReturnType<typeof listPublicMedia>>;

/** Live/imported reviews, falling back to the committed historical import. */
export const loadPublicReviews = cache(async (): Promise<PublicReviews> => {
  try {
    return await getOrFetchPublic("public:reviews", () => listPublicReviews(), { ttlMs: 60_000, timeoutMs: 4_000 });
  } catch (error) {
    log.warn("reviews.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return { reviews: [], source: "historical", summary: { count: 0, rated: 0, average: null, distribution: [0, 0, 0, 0, 0] } };
  }
});

/** Refurbished laptops currently on sale (fetched live on SSR so adds/sales reflect immediately). */
export const loadRefurbished = cache(async (): Promise<PublicRefurbished> => {
  if (!isAdminConfigured()) return [];
  try {
    return await getOrFetchPublic("public:refurbished", () => listPublicRefurbished(), { ttlMs: 0, timeoutMs: 4_000 });
  } catch (error) {
    log.warn("refurbished.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return [];
  }
});

export const loadPublicRefurbished = loadRefurbished;

/** Active authorized business photos, videos, and approved Instagram embeds. */
export const loadPublicMedia = cache(async (): Promise<PublicMedia> => {
  if (!isAdminConfigured()) return [];
  try {
    return await getOrFetchPublic("public:media", () => listPublicMedia(), { ttlMs: 60_000, timeoutMs: 4_000 });
  } catch (error) {
    log.warn("media.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return [];
  }
});

/** Approved website feedback (moderated). Empty when the database is not reachable. */
export const loadCustomerReviews = cache(async (): Promise<PublicCustomerReview[]> => {
  if (!isAdminConfigured()) return [];
  try {
    return await getOrFetchPublic("public:customerReviews", () => listApprovedCustomerReviews(), { ttlMs: 60_000, timeoutMs: 4_000 });
  } catch (error) {
    log.warn("customerReviews.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return [];
  }
});

const EMPTY_SUMMARY: CustomerReviewSummary = { count: 0, average: null, distribution: [0, 0, 0, 0, 0] };

/** Exact totals over all published website reviews (cached briefly). */
export const loadCustomerReviewSummary = cache(async (): Promise<CustomerReviewSummary> => {
  if (!isAdminConfigured()) return EMPTY_SUMMARY;
  try {
    return await getOrFetchPublic("public:customerReviewSummary", () => getCustomerReviewSummary(), { ttlMs: 60_000, timeoutMs: 4_000 });
  } catch (error) {
    log.warn("customerReviewSummary.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return EMPTY_SUMMARY;
  }
});
