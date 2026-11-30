import type { BookingStatus, ServiceJobStatus } from "@lsc/constants";

/**
 * Notification contracts (implemented in Phase 4). Firestore triggers on `serviceJobs` and
 * `bookings` will map status transitions to WhatsApp template messages via automation rules.
 */
export type NotificationTrigger =
  | {
      kind: "service_status_changed";
      jobId: string;
      from: ServiceJobStatus | null;
      to: ServiceJobStatus;
    }
  | {
      kind: "booking_status_changed";
      bookingId: string;
      from: BookingStatus | null;
      to: BookingStatus;
    };
