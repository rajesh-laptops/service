import { SERVICE_JOB_STATUSES, type ServiceJobStatus } from "@lsc/constants";
import { isServiceJobActive } from "@lsc/business-rules";
import type { Booking, ServiceJob } from "@lsc/shared-types";
import { subDays } from "date-fns";
import { toBusinessDateKey } from "@/lib/utils/format";

export interface DashboardMetrics {
  todaysBookings: number;
  activeJobs: number;
  waitingApproval: number;
  readyForCollection: number;
}

export function computeDashboardMetrics(
  bookings: readonly Booking[],
  jobs: readonly ServiceJob[],
  now = new Date(),
): DashboardMetrics {
  const today = toBusinessDateKey(now);
  return {
    todaysBookings: bookings.filter(
      (b) => b.status !== "cancelled" && toBusinessDateKey(b.appointmentAt) === today,
    ).length,
    activeJobs: jobs.filter((j) => isServiceJobActive(j.status)).length,
    waitingApproval: jobs.filter((j) => j.status === "waiting_approval").length,
    readyForCollection: jobs.filter((j) => j.status === "ready_for_collection").length,
  };
}

export interface DailyCount {
  dateKey: string;
  date: Date;
  count: number;
}

/** Bookings per business day for the last `days` days including today. */
export function bookingsPerDay(
  bookings: readonly Booking[],
  days = 7,
  now = new Date(),
): DailyCount[] {
  const buckets: DailyCount[] = Array.from({ length: days }, (_, i) => {
    const date = subDays(now, days - 1 - i);
    return { date, dateKey: toBusinessDateKey(date), count: 0 };
  });
  const index = new Map(buckets.map((b) => [b.dateKey, b]));
  for (const b of bookings) {
    if (b.status === "cancelled") continue;
    const bucket = index.get(toBusinessDateKey(b.appointmentAt));
    if (bucket) bucket.count += 1;
  }
  return buckets;
}

export function statusDistribution(
  jobs: readonly ServiceJob[],
): { status: ServiceJobStatus; count: number }[] {
  const counts = new Map<ServiceJobStatus, number>();
  for (const j of jobs) counts.set(j.status, (counts.get(j.status) ?? 0) + 1);
  return SERVICE_JOB_STATUSES.map((status) => ({ status, count: counts.get(status) ?? 0 }))
    .filter((d) => d.count > 0)
    .sort((a, b) => b.count - a.count);
}

export function upcomingAppointments(
  bookings: readonly Booking[],
  now = new Date(),
  limit = 5,
): Booking[] {
  return bookings
    .filter(
      (b) =>
        (b.status === "pending" || b.status === "confirmed" || b.status === "rescheduled") &&
        new Date(b.appointmentAt) >= now,
    )
    .sort((a, b) => a.appointmentAt.localeCompare(b.appointmentAt))
    .slice(0, limit);
}
