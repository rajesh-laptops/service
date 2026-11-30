import type { ServiceJob } from "@lsc/shared-types";
import { getDemoData } from "@/features/demo/data";
import type { DataSource } from "@/lib/data/source";

/**
 * Service jobs repository. Phase 3 implements the live path as a paginated Firestore query
 * (collection `serviceJobs`, ordered by `registeredAt desc`) through `getFirestoreDb()` with a
 * typed converter. Until then the live collection has no records and is rules-locked.
 */
export async function listServiceJobs(source: DataSource): Promise<ServiceJob[]> {
  if (source === "demo") return getDemoData().serviceJobs;
  return [];
}
