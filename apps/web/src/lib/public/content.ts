import "server-only";
import { cache } from "react";
import {
  getCustomerReviewSummary,
  getPublicRefurbished,
  isAdminConfigured,
  listApprovedCustomerReviews,
  listPublicMedia,
  listPublicRefurbished,
  listPublicReviews,
  type CustomerReviewSummary,
  type PublicCustomerReview,
} from "@lsc/server";
import { createLogger } from "@/lib/logging";
import { getOrFetchPublic } from "./cache";

const log = createLogger("public-content");

export type PublicReviews = Awaited<ReturnType<typeof listPublicReviews>>;
export type PublicRefurbished = Awaited<ReturnType<typeof listPublicRefurbished>>;
export type PublicRefurbishedDetail = Awaited<ReturnType<typeof getPublicRefurbished>>;
export type PublicMedia = Awaited<ReturnType<typeof listPublicMedia>>;

/** Live/imported reviews, falling back to the committed historical import. */
export const loadPublicReviews = cache(async (): Promise<PublicReviews> => {
  try {
    return await getOrFetchPublic("public:reviews", () => listPublicReviews(), {
      ttlMs: 120_000,
      staleMs: 600_000,
      timeoutMs: 4_000,
    });
  } catch (error) {
    log.warn("reviews.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return { reviews: [], source: "historical", summary: { count: 0, rated: 0, average: null, distribution: [0, 0, 0, 0, 0] } };
  }
});

/** Refurbished laptops currently on sale (memory-cached with SWR; invalidated immediately on admin updates/sales). */
export const loadRefurbished = cache(async (): Promise<PublicRefurbished> => {
  if (!isAdminConfigured()) return [];
  try {
    return await getOrFetchPublic("public:refurbished", () => listPublicRefurbished(), {
      ttlMs: 60_000,
      staleMs: 300_000,
      timeoutMs: 4_000,
    });
  } catch (error) {
    log.warn("refurbished.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return [];
  }
});

export const loadPublicRefurbished = loadRefurbished;

/** Single refurbished listing for detail pages (memory-cached with SWR; invalidated on admin updates/sales). */
export const loadPublicRefurbishedById = cache(async (id: string): Promise<PublicRefurbishedDetail> => {
  if (!isAdminConfigured() || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) return null;
  try {
    return await getOrFetchPublic(`public:refurbished:${id}`, () => getPublicRefurbished(id), {
      ttlMs: 60_000,
      staleMs: 300_000,
      timeoutMs: 4_000,
    });
  } catch (error) {
    log.warn("refurbished.detail_load_failed", { id, error: error instanceof Error ? error.message : String(error) });
    return null;
  }
});

/** Active authorized business photos, videos, and approved Instagram embeds. */
export const loadPublicMedia = cache(async (): Promise<PublicMedia> => {
  if (!isAdminConfigured()) return [];
  try {
    return await getOrFetchPublic("public:media", () => listPublicMedia(), {
      ttlMs: 120_000,
      staleMs: 600_000,
      timeoutMs: 4_000,
    });
  } catch (error) {
    log.warn("media.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return [];
  }
});

/** Approved website feedback (moderated). Empty when the database is not reachable. */
export const loadCustomerReviews = cache(async (): Promise<PublicCustomerReview[]> => {
  if (!isAdminConfigured()) return [];
  try {
    return await getOrFetchPublic("public:customerReviews", () => listApprovedCustomerReviews(), {
      ttlMs: 60_000,
      staleMs: 300_000,
      timeoutMs: 4_000,
    });
  } catch (error) {
    log.warn("customerReviews.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return [];
  }
});

const EMPTY_SUMMARY: CustomerReviewSummary = { count: 0, average: null, distribution: [0, 0, 0, 0, 0] };

/** Exact totals over all published website reviews (cached with SWR). */
export const loadCustomerReviewSummary = cache(async (): Promise<CustomerReviewSummary> => {
  if (!isAdminConfigured()) return EMPTY_SUMMARY;
  try {
    return await getOrFetchPublic("public:customerReviewSummary", () => getCustomerReviewSummary(), {
      ttlMs: 60_000,
      staleMs: 300_000,
      timeoutMs: 4_000,
    });
  } catch (error) {
    log.warn("customerReviewSummary.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return EMPTY_SUMMARY;
  }
});
