import type {
  AccountStatus,
  BookingStatus,
  ServiceJobStatus,
  WhatsAppConnectionState,
  WhatsAppMessageStatus,
} from "@lsc/constants";
import type { BadgeTone } from "@/components/ui/badge";

/** Single mapping of domain status → visual tone, reused by every screen. */
export const SERVICE_STATUS_TONE: Record<ServiceJobStatus, BadgeTone> = {
  received: "neutral",
  diagnosing: "info",
  waiting_approval: "warning",
  approved: "info",
  in_repair: "info",
  waiting_parts: "warning",
  quality_check: "info",
  ready_for_collection: "success",
  delivered: "neutral",
  cancelled: "danger",
};

export const BOOKING_STATUS_TONE: Record<BookingStatus, BadgeTone> = {
  pending: "warning",
  confirmed: "info",
  rescheduled: "neutral",
  completed: "success",
  cancelled: "danger",
};

export const ACCOUNT_STATUS_TONE: Record<AccountStatus, BadgeTone> = {
  active: "success",
  inactive: "neutral",
};

export const MESSAGE_STATUS_TONE: Record<WhatsAppMessageStatus, BadgeTone> = {
  queued: "neutral",
  sent: "info",
  delivered: "info",
  read: "success",
  failed: "danger",
};

export const CONNECTION_STATE_TONE: Record<WhatsAppConnectionState, BadgeTone> = {
  not_configured: "neutral",
  disconnected: "warning",
  connected: "success",
  error: "danger",
};
