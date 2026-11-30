import "server-only";
import { cache } from "react";
import { isAdminConfigured, listPublicRefurbished, listPublicReviews } from "@lsc/server";
import { createLogger } from "@/lib/logging";

const log = createLogger("public-content");

export type PublicReviews = Awaited<ReturnType<typeof listPublicReviews>>;
export type PublicRefurbished = Awaited<ReturnType<typeof listPublicRefurbished>>;

/** Live/imported reviews, falling back to the committed historical import. */
export const loadPublicReviews = cache(async (): Promise<PublicReviews> => {
  try {
    return await listPublicReviews();
  } catch (error) {
    log.warn("reviews.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return { reviews: [], source: "historical", summary: { count: 0, rated: 0, average: null } };
  }
});

/** Refurbished laptops currently on sale (empty when the database is not reachable). */
export const loadRefurbished = cache(async (): Promise<PublicRefurbished> => {
  if (!isAdminConfigured()) return [];
  try {
    return await listPublicRefurbished();
  } catch (error) {
    log.warn("refurbished.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return [];
  }
});
