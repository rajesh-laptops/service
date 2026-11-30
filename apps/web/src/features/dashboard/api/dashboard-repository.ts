import type { ActivityLogEntry, Booking, ServiceJob } from "@lsc/shared-types";
import { getDemoData } from "@/features/demo/data";
import type { DataSource } from "@/lib/data/source";

export interface DashboardSnapshot {
  bookings: Booking[];
  serviceJobs: ServiceJob[];
  activity: ActivityLogEntry[];
}

/**
 * Live path: in Phase 3 this becomes server-maintained aggregate documents
 * (`counters/dashboard`) updated by Cloud Functions, plus small Firestore queries.
 */
export async function getDashboardSnapshot(source: DataSource): Promise<DashboardSnapshot> {
  if (source === "demo") {
    const d = getDemoData();
    return { bookings: d.bookings, serviceJobs: d.serviceJobs, activity: d.activity };
  }
  return { bookings: [], serviceJobs: [], activity: [] };
}
