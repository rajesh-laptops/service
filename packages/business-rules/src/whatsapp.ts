import type { ServiceStatus } from "@lsc/constants";

/**
 * WhatsApp Click-to-Chat (https://wa.me). No WhatsApp Business API, no Meta tokens, no webhooks:
 * the app builds a prefilled message link, WhatsApp opens on the owner's phone or computer, and
 * the owner reviews the message and presses Send. Nothing here sends a message by itself.
 */

export const WA_TEMPLATE_KEYS = ["received", "repaired", "ready", "delivered"] as const;
export type WaTemplateKey = (typeof WA_TEMPLATE_KEYS)[number];

/** Placeholders the owner can use in a template. */
export const WA_PLACEHOLDERS = ["customerName", "repairId", "laptop", "problem", "estimate", "status", "shopName", "shopPhone", "shopAddress", "trackingLink"] as const;
export type WaPlaceholder = (typeof WA_PLACEHOLDERS)[number];
export type WaVariables = Record<WaPlaceholder, string>;

const SIGNATURE = "{shopName}\n📞 {shopPhone}\n📍 {shopAddress}";

export const DEFAULT_WA_TEMPLATES: Record<WaTemplateKey, string> = {
  received: `Hello {customerName},\n\nWe have received your laptop at {shopName}. Thank you for choosing us.\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Problem:* {problem}\n*Estimated amount:* {estimate}\n*Status:* {status}\n\nTrack your repair: {trackingLink}\n\n${SIGNATURE}`,
  repaired: `Hello {customerName},\n\nGood news! Your laptop has been repaired.\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Amount:* {estimate}\n*Status:* {status}\n\nWe will message you as soon as it is ready to collect.\n\n${SIGNATURE}`,
  ready: `Hello {customerName},\n\nYour laptop is *ready to collect*.\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Amount:* {estimate}\n\nPlease bring your Repair ID when you visit.\n\n${SIGNATURE}`,
  delivered: `Hello {customerName},\n\nYour laptop has been delivered. Thank you for choosing {shopName}!\n\n*Repair ID:* {repairId}\n*Laptop:* {laptop}\n*Status:* {status}\n\nIf you face any issue, just reply to this chat or call us.\n\n${SIGNATURE}`,
};

export const WA_TEMPLATE_MAX = 1500;

/** Fill `{placeholder}` tokens. Unknown tokens stay as typed so the owner can see the mistake in the preview. */
export function renderWaTemplate(template: string, vars: Partial<WaVariables>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = (vars as Record<string, string | undefined>)[key];
    return value === undefined ? match : value;
  });
}

/** 10-digit Indian mobile (6–9 start) from any common way of writing it, or null. */
export function normalizeWaPhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = input.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** `https://wa.me/91XXXXXXXXXX?text=…`, or null when the number is not a valid Indian mobile. */
export function buildWhatsAppLink(phone: string | null | undefined, message: string): string | null {
  const digits = normalizeWaPhone(phone);
  if (!digits) return null;
  const text = message.trim();
  return `https://wa.me/91${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/* ------------------------- simple stages for the owner ------------------------ */

/** Dashboard buckets. */
export const REPAIR_BUCKETS = ["received", "in_progress", "repaired", "ready", "delivered", "cancelled"] as const;
export type RepairBucket = (typeof REPAIR_BUCKETS)[number];

const BUCKET_OF: Record<ServiceStatus, RepairBucket> = {
  SERVICE_CREATED: "received",
  LAPTOP_RECEIVED: "received",
  INTAKE_COMPLETED: "received",
  ASSIGNED_TO_TECHNICIAN: "received",
  REOPENED: "received",
  DIAGNOSIS_PENDING: "in_progress",
  DIAGNOSIS_IN_PROGRESS: "in_progress",
  DIAGNOSIS_COMPLETED: "in_progress",
  ESTIMATE_PREPARED: "in_progress",
  AWAITING_CUSTOMER_APPROVAL: "in_progress",
  APPROVED: "in_progress",
  REPAIR_PENDING: "in_progress",
  REPAIR_IN_PROGRESS: "in_progress",
  PARTS_REQUIRED: "in_progress",
  PARTS_ORDERED: "in_progress",
  PARTS_RECEIVED: "in_progress",
  QUALITY_TESTING: "in_progress",
  TESTING_FAILED: "in_progress",
  ON_HOLD: "in_progress",
  REPAIR_COMPLETED: "repaired",
  TESTING_PASSED: "repaired",
  READY_FOR_COLLECTION: "ready",
  PAYMENT_PENDING: "ready",
  PARTIALLY_PAID: "ready",
  PAID: "ready",
  DELIVERED: "delivered",
  WARRANTY_ACTIVE: "delivered",
  CLOSED: "delivered",
  REJECTED: "cancelled",
  CANCELLED: "cancelled",
};

export function repairBucketOf(status: ServiceStatus): RepairBucket {
  return BUCKET_OF[status] ?? "in_progress";
}

/** The workflow stages the owner moves a repair through, in order. */
export const REPAIR_STAGES = ["received", "diagnosis", "estimate", "approval", "repair", "repaired", "quality_check", "ready", "payment", "delivered"] as const;
export type RepairStage = (typeof REPAIR_STAGES)[number];

export const STAGE_STATUS: Record<RepairStage, ServiceStatus> = {
  received: "LAPTOP_RECEIVED",
  diagnosis: "DIAGNOSIS_IN_PROGRESS",
  estimate: "ESTIMATE_PREPARED",
  approval: "APPROVED",
  repair: "REPAIR_IN_PROGRESS",
  repaired: "REPAIR_COMPLETED",
  quality_check: "QUALITY_TESTING",
  ready: "READY_FOR_COLLECTION",
  payment: "PAYMENT_PENDING",
  delivered: "DELIVERED",
};

const STAGE_OF: Partial<Record<ServiceStatus, RepairStage>> = {
  SERVICE_CREATED: "received",
  LAPTOP_RECEIVED: "received",
  INTAKE_COMPLETED: "received",
  ASSIGNED_TO_TECHNICIAN: "received",
  REOPENED: "received",
  DIAGNOSIS_PENDING: "diagnosis",
  DIAGNOSIS_IN_PROGRESS: "diagnosis",
  DIAGNOSIS_COMPLETED: "diagnosis",
  ESTIMATE_PREPARED: "estimate",
  AWAITING_CUSTOMER_APPROVAL: "estimate",
  APPROVED: "approval",
  REPAIR_PENDING: "repair",
  REPAIR_IN_PROGRESS: "repair",
  PARTS_REQUIRED: "repair",
  PARTS_ORDERED: "repair",
  PARTS_RECEIVED: "repair",
  REPAIR_COMPLETED: "repaired",
  QUALITY_TESTING: "quality_check",
  TESTING_FAILED: "quality_check",
  TESTING_PASSED: "quality_check",
  READY_FOR_COLLECTION: "ready",
  PAYMENT_PENDING: "payment",
  PARTIALLY_PAID: "payment",
  PAID: "payment",
  DELIVERED: "delivered",
  WARRANTY_ACTIVE: "delivered",
  CLOSED: "delivered",
};

/** Current workflow stage, or null for cancelled / rejected / on-hold repairs. */
export function repairStageOf(status: ServiceStatus): RepairStage | null {
  return STAGE_OF[status] ?? null;
}

/** Customer-friendly status text used in messages. */
export const STATUS_TEXT: Record<RepairBucket, string> = {
  received: "Received",
  in_progress: "In progress",
  repaired: "Repaired",
  ready: "Ready to collect",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export function customerStatusText(status: ServiceStatus): string {
  if (status === "ON_HOLD") return "On hold";
  if (status === "AWAITING_CUSTOMER_APPROVAL") return "Waiting for your approval";
  if (status === "PAYMENT_PENDING" || status === "PARTIALLY_PAID") return "Ready to collect (payment pending)";
  return STATUS_TEXT[repairBucketOf(status)];
}

/** Which template fits the repair's current status. */
export function templateForStatus(status: ServiceStatus): WaTemplateKey {
  const bucket = repairBucketOf(status);
  if (bucket === "repaired") return "repaired";
  if (bucket === "ready") return "ready";
  if (bucket === "delivered") return "delivered";
  return "received";
}

/** ₹ amount for messages, e.g. 150000 paise → "₹1,500". */
export function formatRupees(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isFinite(paise) || paise <= 0) return "To be confirmed";
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString("en-IN", { maximumFractionDigits: rupees % 1 ? 2 : 0 })}`;
}
