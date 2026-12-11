import "server-only";
import { cache } from "react";
import { getPublicBusinessProfile, isAdminConfigured } from "@lsc/server";
import { createLogger } from "@/lib/logging";
import { getOrFetchPublic } from "./cache";

export type PublicProfile = Awaited<ReturnType<typeof getPublicBusinessProfile>>;
const log = createLogger("public-profile");

/** Business details exactly as configured by the admin in Settings — never invented. */
export const loadPublicProfile = cache(async (): Promise<PublicProfile | null> => {
  if (!isAdminConfigured()) return null;
  try {
    return await getOrFetchPublic("public:profile", () => getPublicBusinessProfile(), {
      ttlMs: 120_000,
      staleMs: 600_000,
      timeoutMs: 4_000,
    });
  } catch (error) {
    log.warn("profile.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return null;
  }
});
