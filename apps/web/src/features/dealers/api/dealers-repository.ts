import type { Dealer, ServiceJob } from "@lsc/shared-types";
import { getDemoData } from "@/features/demo/data";
import type { DataSource } from "@/lib/data/source";

/** Live path (Phase 2): Firestore `dealers`; settlements come from the Finance module (Phase 5). */
export async function listDealers(source: DataSource): Promise<Dealer[]> {
  if (source === "demo") return getDemoData().dealers;
  return [];
}

export async function listDealerSubmissions(
  source: DataSource,
  dealerId: string,
): Promise<ServiceJob[]> {
  if (source === "demo")
    return getDemoData()
      .serviceJobs.filter((j) => j.dealerId === dealerId)
      .slice(0, 5);
  return [];
}
