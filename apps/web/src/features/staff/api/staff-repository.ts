import type { StaffMember } from "@lsc/shared-types";
import { getDemoData } from "@/features/demo/data";
import type { DataSource } from "@/lib/data/source";

/** Live path (Phase 2): Firestore `staff`, readable by Admin only. */
export async function listStaff(source: DataSource): Promise<StaffMember[]> {
  if (source === "demo") return getDemoData().staff;
  return [];
}
