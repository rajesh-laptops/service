import { BOOKING_STATUSES, type BookingStatus } from "@lsc/constants";
import type { Booking } from "@lsc/shared-types";
import { inDateRange } from "@/features/services/model/filters";

export interface BookingFilters {
  query: string;
  statuses: BookingStatus[];
  from: string;
  to: string;
}

export const EMPTY_BOOKING_FILTERS: BookingFilters = { query: "", statuses: [], from: "", to: "" };

export function filterBookings(bookings: readonly Booking[], f: BookingFilters): Booking[] {
  const q = f.query.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  return bookings.filter((b) => {
    if (f.statuses.length > 0 && !f.statuses.includes(b.status)) return false;
    if (!inDateRange(b.appointmentAt, f.from, f.to)) return false;
    if (!q) return true;
    const hay =
      `${b.displayId} ${b.customerName} ${b.laptopBrand} ${b.laptopModel ?? ""} ${b.issueSummary}`.toLowerCase();
    return hay.includes(q) || (qDigits.length >= 3 && b.customerPhone.includes(qDigits));
  });
}

export function countByBookingStatus(bookings: readonly Booking[]): Record<BookingStatus, number> {
  const counts = Object.fromEntries(BOOKING_STATUSES.map((s) => [s, 0])) as Record<
    BookingStatus,
    number
  >;
  for (const b of bookings) counts[b.status] += 1;
  return counts;
}
