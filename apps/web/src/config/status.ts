import type { AccountStatus, BookingStatus, EstimateStatus, NotificationJobStatus, ServiceStatus, SubmissionStatus, TemplateApprovalStatus, WhatsAppMessageStatus } from "@lsc/constants";
import type { BadgeTone } from "@/components/ui/badge";

/** Single mapping of domain status → visual tone. Labels always accompany color. */
export const SERVICE_TONE: Record<ServiceStatus, BadgeTone> = {
  SERVICE_CREATED: "neutral",
  LAPTOP_RECEIVED: "neutral",
  INTAKE_COMPLETED: "neutral",
  ASSIGNED_TO_TECHNICIAN: "info",
  DIAGNOSIS_PENDING: "info",
  DIAGNOSIS_IN_PROGRESS: "info",
  DIAGNOSIS_COMPLETED: "info",
  ESTIMATE_PREPARED: "info",
  AWAITING_CUSTOMER_APPROVAL: "warning",
  APPROVED: "success",
  REJECTED: "danger",
  REPAIR_PENDING: "info",
  REPAIR_IN_PROGRESS: "info",
  PARTS_REQUIRED: "warning",
  PARTS_ORDERED: "warning",
  PARTS_RECEIVED: "info",
  REPAIR_COMPLETED: "success",
  QUALITY_TESTING: "info",
  TESTING_FAILED: "danger",
  TESTING_PASSED: "success",
  READY_FOR_COLLECTION: "success",
  PAYMENT_PENDING: "warning",
  PARTIALLY_PAID: "warning",
  PAID: "success",
  DELIVERED: "neutral",
  WARRANTY_ACTIVE: "success",
  CLOSED: "neutral",
  ON_HOLD: "warning",
  CANCELLED: "danger",
  REOPENED: "warning",
};

export const BOOKING_TONE: Record<BookingStatus, BadgeTone> = {
  NEW: "info",
  CONFIRMED: "success",
  RESCHEDULE_REQUESTED: "warning",
  RESCHEDULED: "info",
  CUSTOMER_CANCELLED: "neutral",
  REJECTED: "danger",
  CONVERTED_TO_SERVICE: "success",
  COMPLETED: "neutral",
};

export const SUBMISSION_TONE: Record<SubmissionStatus, BadgeTone> = {
  DRAFT: "neutral",
  SUBMITTED: "info",
  UNDER_REVIEW: "info",
  NEEDS_INFORMATION: "warning",
  ACCEPTED: "success",
  REJECTED: "danger",
  CONVERTED_TO_SERVICE: "success",
  CANCELLED: "neutral",
};

export const ACCOUNT_TONE: Record<AccountStatus, BadgeTone> = { invited: "info", active: "success", suspended: "warning", deactivated: "neutral" };
export const ESTIMATE_TONE: Record<EstimateStatus, BadgeTone> = { PUBLISHED: "warning", APPROVED: "success", REJECTED: "danger", SUPERSEDED: "neutral", EXPIRED: "neutral" };
export const MESSAGE_TONE: Record<WhatsAppMessageStatus, BadgeTone> = { queued: "neutral", sent: "info", delivered: "info", read: "success", failed: "danger", received: "neutral" };
export const TEMPLATE_TONE: Record<TemplateApprovalStatus, BadgeTone> = { NOT_SUBMITTED: "neutral", PENDING: "warning", APPROVED: "success", REJECTED: "danger", PAUSED: "warning", DISABLED: "neutral" };
export const JOB_TONE: Record<NotificationJobStatus, BadgeTone> = { PENDING: "neutral", PROCESSING: "info", SENT: "success", FAILED: "danger", SKIPPED: "outline" };
