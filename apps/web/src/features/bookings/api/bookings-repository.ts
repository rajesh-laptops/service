import type { Booking } from "@lsc/shared-types";
import { getDemoData } from "@/features/demo/data";
import type { DataSource } from "@/lib/data/source";

/** Live path (Phase 3): Firestore `bookings` ordered by `appointmentAt`. */
export async function listBookings(source: DataSource): Promise<Booking[]> {
  if (source === "demo") return getDemoData().bookings;
  return [];
}
