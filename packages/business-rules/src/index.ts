/**
 * @lsc/business-rules — pure, framework-free business logic. The server enforces these
 * rules on every command; the UI uses the same functions only to decide what to show.
 * Money is always integer paise.
 */
import {
  PERMISSIONS,
  WHATSAPP_SERVICE_WINDOW_HOURS,
  type AccountStatus,
  type BookingStatus,
  type ConsentStatus,
  type DealerTxnType,
  type InventoryTxnType,
  type Permission,
  type ServiceStatus,
  type SubmissionStatus,
  type TemplateApprovalStatus,
  type UserRole,
} from "@lsc/constants";

/* ================================ results ================================== */

export type RuleFailure = { ok: false; code: string; message: string };
export type RuleResult = { ok: true } | RuleFailure;
const ok: RuleResult = { ok: true };
const fail = (code: string, message: string): RuleFailure => ({ ok: false, code, message });

/* ========================= service job state machine ======================== */

export const SERVICE_TRANSITIONS: Record<ServiceStatus, readonly ServiceStatus[]> = {
  SERVICE_CREATED: ["LAPTOP_RECEIVED"],
  LAPTOP_RECEIVED: ["INTAKE_COMPLETED"],
  INTAKE_COMPLETED: ["ASSIGNED_TO_TECHNICIAN"],
  ASSIGNED_TO_TECHNICIAN: ["DIAGNOSIS_PENDING", "DIAGNOSIS_IN_PROGRESS"],
  DIAGNOSIS_PENDING: ["DIAGNOSIS_IN_PROGRESS"],
  DIAGNOSIS_IN_PROGRESS: ["DIAGNOSIS_COMPLETED"],
  DIAGNOSIS_COMPLETED: ["ESTIMATE_PREPARED"],
  ESTIMATE_PREPARED: ["AWAITING_CUSTOMER_APPROVAL"],
  AWAITING_CUSTOMER_APPROVAL: ["APPROVED", "REJECTED", "ESTIMATE_PREPARED"],
  APPROVED: ["REPAIR_PENDING"],
  REJECTED: ["ESTIMATE_PREPARED", "READY_FOR_COLLECTION"],
  REPAIR_PENDING: ["REPAIR_IN_PROGRESS"],
  REPAIR_IN_PROGRESS: ["PARTS_REQUIRED", "REPAIR_COMPLETED", "ESTIMATE_PREPARED"],
  PARTS_REQUIRED: ["PARTS_ORDERED", "REPAIR_IN_PROGRESS"],
  PARTS_ORDERED: ["PARTS_RECEIVED"],
  PARTS_RECEIVED: ["REPAIR_IN_PROGRESS"],
  REPAIR_COMPLETED: ["QUALITY_TESTING"],
  QUALITY_TESTING: ["TESTING_PASSED", "TESTING_FAILED"],
  TESTING_FAILED: ["REPAIR_IN_PROGRESS"],
  TESTING_PASSED: ["READY_FOR_COLLECTION"],
  READY_FOR_COLLECTION: ["PAYMENT_PENDING", "PARTIALLY_PAID", "PAID", "DELIVERED"],
  PAYMENT_PENDING: ["PARTIALLY_PAID", "PAID", "DELIVERED"],
  PARTIALLY_PAID: ["PAID", "PAYMENT_PENDING", "DELIVERED"],
  PAID: ["DELIVERED", "PARTIALLY_PAID", "PAYMENT_PENDING"],
  DELIVERED: ["WARRANTY_ACTIVE", "CLOSED"],
  WARRANTY_ACTIVE: ["CLOSED", "REOPENED"],
  CLOSED: ["REOPENED"],
  REOPENED: ["ASSIGNED_TO_TECHNICIAN", "DIAGNOSIS_PENDING"],
  ON_HOLD: [], // resumes to the status it was put on hold from (see canTransitionService)
  CANCELLED: ["REOPENED"],
};

/** States from which ON_HOLD / CANCELLED are not allowed. */
const FINAL_STATES: readonly ServiceStatus[] = ["DELIVERED", "WARRANTY_ACTIVE", "CLOSED", "CANCELLED", "ON_HOLD"];

export const ACTIVE_SERVICE_STATUSES: readonly ServiceStatus[] = [
  "SERVICE_CREATED",
  "LAPTOP_RECEIVED",
  "INTAKE_COMPLETED",
  "ASSIGNED_TO_TECHNICIAN",
  "DIAGNOSIS_PENDING",
  "DIAGNOSIS_IN_PROGRESS",
  "DIAGNOSIS_COMPLETED",
  "ESTIMATE_PREPARED",
  "AWAITING_CUSTOMER_APPROVAL",
  "APPROVED",
  "REJECTED",
  "REPAIR_PENDING",
  "REPAIR_IN_PROGRESS",
  "PARTS_REQUIRED",
  "PARTS_ORDERED",
  "PARTS_RECEIVED",
  "REPAIR_COMPLETED",
  "QUALITY_TESTING",
  "TESTING_FAILED",
  "TESTING_PASSED",
  "REOPENED",
  "ON_HOLD",
];

/** Statuses a customer can see the "awaiting collection / payment" journey in. */
export const COLLECTION_STATUSES: readonly ServiceStatus[] = ["READY_FOR_COLLECTION", "PAYMENT_PENDING", "PARTIALLY_PAID", "PAID"];

export function isServiceActive(status: ServiceStatus): boolean {
  return ACTIVE_SERVICE_STATUSES.includes(status);
}

export interface ServiceGuardContext {
  /** Status the job was in before ON_HOLD (needed to resume). */
  holdFromStatus?: ServiceStatus | null;
  hasApprovedEstimate: boolean;
  testingPassed: boolean;
  /** Customer declined the estimate, so the laptop is returned without repair. */
  repairDeclined: boolean;
  chargesTotalPaise: number;
  netPaidPaise: number;
  intakeCompleted: boolean;
}

/**
 * Validate a service status change. `override` (Admin with a mandatory reason, audited) skips the
 * business guards but never the transition graph.
 */
export function canTransitionService(from: ServiceStatus, to: ServiceStatus, ctx: ServiceGuardContext, override = false): RuleResult {
  if (from === to) return fail("NO_CHANGE", "The service is already in this status.");

  let graphAllows: boolean;
  if (to === "ON_HOLD" || to === "CANCELLED") graphAllows = !FINAL_STATES.includes(from);
  else if (from === "ON_HOLD") graphAllows = ctx.holdFromStatus === to;
  else graphAllows = SERVICE_TRANSITIONS[from].includes(to);
  if (!graphAllows) return fail("INVALID_TRANSITION", `Cannot move a service from ${from} to ${to}.`);
  if (override) return ok;

  const outstanding = ctx.chargesTotalPaise - ctx.netPaidPaise;
  switch (to) {
    case "ASSIGNED_TO_TECHNICIAN":
      if (from === "INTAKE_COMPLETED" && !ctx.intakeCompleted) return fail("INTAKE_REQUIRED", "Complete the intake checklist first.");
      break;
    case "REPAIR_PENDING":
      if (!ctx.hasApprovedEstimate) return fail("APPROVAL_REQUIRED", "The customer has not approved an estimate yet.");
      break;
    case "READY_FOR_COLLECTION":
      if (!ctx.testingPassed && !ctx.repairDeclined) return fail("TESTING_REQUIRED", "Quality testing must pass before the laptop is ready.");
      break;
    case "PAID":
      if (outstanding > 0) return fail("BALANCE_OUTSTANDING", "There is still an outstanding balance.");
      break;
    // DELIVERED: handover is never blocked by payment entry — payments are recorded separately
    // (Payments page) after the laptop is handed over, and any balance stays visible there.
    case "CLOSED":
      if (outstanding > 0) return fail("BALANCE_OUTSTANDING", "A service cannot be closed with an outstanding balance.");
      break;
  }
  return ok;
}

/** Status after payment changes, if the job is in the collection phase. */
export function paymentStatusFor(current: ServiceStatus, chargesTotalPaise: number, netPaidPaise: number): ServiceStatus {
  if (!COLLECTION_STATUSES.includes(current)) return current;
  if (chargesTotalPaise <= 0) return current;
  if (netPaidPaise >= chargesTotalPaise) return "PAID";
  if (netPaidPaise > 0) return "PARTIALLY_PAID";
  return current === "READY_FOR_COLLECTION" ? current : "PAYMENT_PENDING";
}

/* ============================ booking state machine ========================= */

export const BOOKING_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  NEW: ["CONFIRMED", "RESCHEDULE_REQUESTED", "RESCHEDULED", "CUSTOMER_CANCELLED", "REJECTED", "CONVERTED_TO_SERVICE"],
  CONFIRMED: ["RESCHEDULE_REQUESTED", "RESCHEDULED", "CUSTOMER_CANCELLED", "REJECTED", "CONVERTED_TO_SERVICE"],
  RESCHEDULE_REQUESTED: ["RESCHEDULED", "CUSTOMER_CANCELLED", "REJECTED"],
  RESCHEDULED: ["CONFIRMED", "RESCHEDULE_REQUESTED", "CUSTOMER_CANCELLED", "REJECTED", "CONVERTED_TO_SERVICE"],
  CUSTOMER_CANCELLED: [],
  REJECTED: [],
  CONVERTED_TO_SERVICE: ["COMPLETED"],
  COMPLETED: [],
};

/** Cancelled/rejected bookings may only be restored to NEW by an Admin recovery with a reason. */
export function canTransitionBooking(from: BookingStatus, to: BookingStatus, recovery = false): RuleResult {
  if (recovery && (from === "CUSTOMER_CANCELLED" || from === "REJECTED") && to === "NEW") return ok;
  if (!BOOKING_TRANSITIONS[from].includes(to)) return fail("INVALID_TRANSITION", `Cannot move a booking from ${from} to ${to}.`);
  return ok;
}

/* ========================= dealer submission machine ======================== */

export const SUBMISSION_TRANSITIONS: Record<SubmissionStatus, readonly SubmissionStatus[]> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["UNDER_REVIEW", "NEEDS_INFORMATION", "ACCEPTED", "REJECTED", "CANCELLED"],
  UNDER_REVIEW: ["NEEDS_INFORMATION", "ACCEPTED", "REJECTED"],
  NEEDS_INFORMATION: ["SUBMITTED", "CANCELLED"],
  ACCEPTED: ["CONVERTED_TO_SERVICE"],
  REJECTED: [],
  CONVERTED_TO_SERVICE: [],
  CANCELLED: [],
};

export function canTransitionSubmission(from: SubmissionStatus, to: SubmissionStatus): RuleResult {
  return SUBMISSION_TRANSITIONS[from].includes(to) ? ok : fail("INVALID_TRANSITION", `Cannot move a submission from ${from} to ${to}.`);
}

/* ================================ permissions =============================== */

export interface PermissionSubject {
  role: UserRole;
  status: AccountStatus;
  permissions?: readonly string[];
}

/**
 * Admin has every permission. Staff permissions are granted per user by Admin.
 * Dealers and customers never hold staff permissions — their access is ownership-scoped.
 * Inactive accounts have no permissions at all.
 */
export function can(subject: PermissionSubject | null | undefined, permission: Permission): boolean {
  if (!subject || subject.status !== "active") return false;
  if (subject.role === "admin") return true;
  if (subject.role === "staff") return (subject.permissions ?? []).includes(permission);
  return false;
}

export function sanitizePermissions(input: readonly string[]): Permission[] {
  return [...new Set(input)].filter((p): p is Permission => (PERMISSIONS as readonly string[]).includes(p)).sort();
}

/** Staff may only modify jobs assigned to them unless they hold `services.viewAll`. */
/**
 * Every active staff member who can view repairs may read and work on every repair — the
 * assigned technician is a responsibility marker, not an access gate. (The `assignedTechnicianId`
 * argument is kept for call-site compatibility.)
 */
export function canStaffActOnJob(subject: PermissionSubject & { uid: string }, _assignedTechnicianId?: string | null): boolean {
  if (subject.role === "admin") return subject.status === "active";
  if (subject.role !== "staff" || subject.status !== "active") return false;
  const perms = subject.permissions ?? [];
  return perms.includes("services.view") || perms.includes("services.viewAll") || perms.includes("services.update");
}

/* ============================ estimates and tax ============================= */

export interface MoneyLine {
  quantity: number;
  unitPricePaise: number;
}

export interface EstimateTotals {
  subtotalPaise: number;
  discountPaise: number;
  taxablePaise: number;
  taxPaise: number;
  totalPaise: number;
}

function assertInt(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 0) throw new RangeError(`${name} must be a non-negative integer`);
}

/** Round half up for non-negative integers: (a * bps) / 10000. */
export function percentOfPaise(amountPaise: number, basisPoints: number): number {
  assertInt(amountPaise, "amount");
  assertInt(basisPoints, "basisPoints");
  return Math.floor((amountPaise * basisPoints + 5000) / 10000);
}

export function calculateEstimate(lines: readonly MoneyLine[], discountPaise: number, taxRateBps: number): EstimateTotals {
  assertInt(discountPaise, "discount");
  const subtotalPaise = lines.reduce((sum, l) => {
    assertInt(l.quantity, "quantity");
    assertInt(l.unitPricePaise, "unitPrice");
    return sum + l.quantity * l.unitPricePaise;
  }, 0);
  if (discountPaise > subtotalPaise) throw new RangeError("Discount cannot exceed the subtotal");
  const taxablePaise = subtotalPaise - discountPaise;
  const taxPaise = percentOfPaise(taxablePaise, taxRateBps);
  return { subtotalPaise, discountPaise, taxablePaise, taxPaise, totalPaise: taxablePaise + taxPaise };
}

/* ================================= payments ================================= */

export interface PaymentRecordLike {
  type: "PAYMENT" | "REFUND" | "REVERSAL";
  amountPaise: number;
  status: "COMPLETED" | "PENDING" | "FAILED";
}

/** Net money received: completed payments minus refunds and reversals. */
export function netPaid(records: readonly PaymentRecordLike[]): number {
  return records.reduce((sum, r) => {
    if (r.status !== "COMPLETED") return sum;
    return r.type === "PAYMENT" ? sum + r.amountPaise : sum - r.amountPaise;
  }, 0);
}

export function validatePayment(amountPaise: number, chargesTotalPaise: number, netPaidPaise: number, allowAdvance: boolean): RuleResult {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) return fail("INVALID_AMOUNT", "Amount must be greater than zero.");
  const outstanding = chargesTotalPaise - netPaidPaise;
  if (!allowAdvance && amountPaise > outstanding) return fail("EXCEEDS_OUTSTANDING", "Payment exceeds the outstanding balance.");
  return ok;
}

export function validateRefund(amountPaise: number, netPaidPaise: number): RuleResult {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) return fail("INVALID_AMOUNT", "Amount must be greater than zero.");
  if (amountPaise > netPaidPaise) return fail("EXCEEDS_PAID", "Refund cannot exceed the amount paid.");
  return ok;
}

/* ================================ dealer ledger ============================= */

/** Signed effect on what the dealer owes the service center. */
export function dealerTxnEffect(type: DealerTxnType, amountPaise: number): number {
  switch (type) {
    case "CHARGE":
    case "REFUND":
      return amountPaise;
    case "PAYMENT":
    case "SETTLEMENT":
      return -amountPaise;
    case "ADJUSTMENT":
      return amountPaise; // signed by the caller (+ increases dues, − reduces)
  }
}

export function dealerBalance(txns: readonly { type: DealerTxnType; amountPaise: number; status?: string }[]): number {
  return txns.filter((t) => t.status !== "VOID").reduce((sum, t) => sum + dealerTxnEffect(t.type, t.amountPaise), 0);
}

export function validateDealerTxn(type: DealerTxnType, amountPaise: number): RuleResult {
  if (!Number.isInteger(amountPaise) || amountPaise === 0) return fail("INVALID_AMOUNT", "Amount must be a non-zero integer.");
  if (type !== "ADJUSTMENT" && amountPaise < 0) return fail("INVALID_AMOUNT", "Only adjustments may be negative.");
  return ok;
}

/* ================================== inventory =============================== */

export interface StockState {
  stock: number;
  reserved: number;
}

/**
 * Apply an inventory movement. Never produces negative stock or reservations, and never
 * reserves more than is available. `fromReservation` consumes reserved units first.
 */
export function applyStockMovement(state: StockState, type: InventoryTxnType, quantity: number, opts?: { fromReservation?: boolean }): StockState | RuleFailure {
  if (!Number.isInteger(quantity) || quantity === 0) return fail("INVALID_QUANTITY", "Quantity must be a non-zero integer.");
  if (type !== "ADJUST" && quantity < 0) return fail("INVALID_QUANTITY", "Quantity must be positive.");
  const available = state.stock - state.reserved;
  switch (type) {
    case "STOCK_IN":
    case "RETURN":
      return { stock: state.stock + quantity, reserved: state.reserved };
    case "STOCK_OUT":
    case "DAMAGED":
      if (quantity > available) return fail("INSUFFICIENT_STOCK", "Not enough unreserved stock.");
      return { stock: state.stock - quantity, reserved: state.reserved };
    case "RESERVE":
      if (quantity > available) return fail("INSUFFICIENT_STOCK", "Not enough stock to reserve.");
      return { stock: state.stock, reserved: state.reserved + quantity };
    case "RELEASE":
      if (quantity > state.reserved) return fail("INVALID_QUANTITY", "Cannot release more than is reserved.");
      return { stock: state.stock, reserved: state.reserved - quantity };
    case "CONSUME": {
      const fromRes = opts?.fromReservation ? Math.min(quantity, state.reserved) : 0;
      if (quantity - fromRes > available) return fail("INSUFFICIENT_STOCK", "Not enough stock for this job.");
      return { stock: state.stock - quantity, reserved: state.reserved - fromRes };
    }
    case "ADJUST": {
      const next = state.stock + quantity;
      if (next < state.reserved || next < 0) return fail("INSUFFICIENT_STOCK", "Adjustment would make stock negative.");
      return { stock: next, reserved: state.reserved };
    }
  }
}

export function isRuleFailure(value: unknown): value is RuleFailure {
  return typeof value === "object" && value !== null && (value as RuleResult).ok === false;
}

export function isLowStock(item: { stock: number; reserved: number; minStock: number }): boolean {
  return item.stock - item.reserved <= item.minStock;
}

/* ================================= attendance =============================== */

export interface AttendanceComputation {
  workedMinutes: number;
  late: boolean;
}

/** Times are minutes since midnight in the business timezone. */
export function computeAttendance(checkInMinute: number, checkOutMinute: number | null, shiftStartMinute: number, graceMinutes: number): AttendanceComputation {
  const late = checkInMinute > shiftStartMinute + graceMinutes;
  const workedMinutes = checkOutMinute === null ? 0 : Math.max(0, checkOutMinute - checkInMinute);
  return { workedMinutes, late };
}

export function parseClock(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/* =========================== WhatsApp & notifications ======================= */

export interface WhatsAppEligibilityInput {
  configured: boolean;
  eventEnabled: boolean;
  consent: ConsentStatus;
  optedOut: boolean;
  phoneValid: boolean;
  templateStatus: TemplateApprovalStatus | null;
  templateEnabled: boolean;
}

/** Whether an automated (template) WhatsApp notification may be sent. */
export function whatsappNotificationEligibility(i: WhatsAppEligibilityInput): RuleResult {
  if (!i.eventEnabled) return fail("EVENT_DISABLED", "This automation is disabled.");
  if (!i.phoneValid) return fail("INVALID_PHONE", "The recipient phone number is invalid.");
  if (i.optedOut) return fail("OPTED_OUT", "The customer opted out of WhatsApp messages.");
  if (i.consent !== "granted") return fail("NO_CONSENT", "The customer has not consented to WhatsApp messages.");
  if (!i.configured) return fail("NOT_CONFIGURED", "WhatsApp Cloud API is not configured.");
  if (!i.templateStatus) return fail("NO_TEMPLATE", "No template is configured for this event and language.");
  if (i.templateStatus !== "APPROVED") return fail("TEMPLATE_NOT_APPROVED", "The template is not approved by Meta.");
  if (!i.templateEnabled) return fail("TEMPLATE_DISABLED", "The template is disabled.");
  return ok;
}

/** Free-form (non-template) messages are only allowed inside Meta's customer-service window. */
export function isServiceWindowOpen(lastInboundAt: Date | null, now: Date = new Date()): boolean {
  if (!lastInboundAt) return false;
  return now.getTime() - lastInboundAt.getTime() < WHATSAPP_SERVICE_WINDOW_HOURS * 3600 * 1000;
}

const OPT_OUT = /^\s*(stop|unsubscribe|opt[\s-]?out|cancel|ఆపు|ఆపండి|रोकें|बंद करें|बंद)\s*$/i;
const OPT_IN = /^\s*(start|subscribe|opt[\s-]?in|unstop|ప్రారంభించు|शुरू)\s*$/i;

export function detectConsentKeyword(text: string): "opt_out" | "opt_in" | null {
  if (OPT_OUT.test(text)) return "opt_out";
  if (OPT_IN.test(text)) return "opt_in";
  return null;
}

/** Message status only moves forward (webhooks may arrive out of order). */
const STATUS_RANK = { queued: 0, sent: 1, delivered: 2, read: 3, failed: 4, received: 0 } as const;
export function shouldApplyMessageStatus(current: keyof typeof STATUS_RANK, incoming: keyof typeof STATUS_RANK): boolean {
  if (current === "failed") return false;
  if (incoming === "failed") return current !== "read" && current !== "delivered";
  return STATUS_RANK[incoming] > STATUS_RANK[current];
}

/* ================================== display ================================= */

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "").slice(-10);
  if (digits.length < 10) return "•••";
  return `+91 ${digits.slice(0, 2)}•••••${digits.slice(7)}`;
}

export function maskIdentifier(value: string, visible = 4): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.length <= visible) return "•".repeat(trimmed.length);
  return `${"•".repeat(Math.min(6, trimmed.length - visible))}${trimmed.slice(-visible)}`;
}

/**
 * Privacy-safe customer first name for public tracking and WhatsApp greetings.
 * Never returns a full name, phone number, or email address.
 */
export function extractCustomerFirstName(fullName: string | null | undefined): string {
  const cleaned = (fullName ?? "").trim().replace(/\s+/g, " ");
  if (!cleaned) return "Customer";
  const firstToken = cleaned.split(" ")[0]?.replace(/^[^A-Za-z\u0900-\u097F\u0C00-\u0C7F]+|[^A-Za-z\u0900-\u097F\u0C00-\u0C7F'.-]+$/g, "") ?? "";
  if (!firstToken || firstToken.includes("@") || /^\+?\d+$/.test(firstToken)) return "Customer";
  return firstToken.slice(0, 40);
}

/** Single-line sanitized problem summary safe for Meta WhatsApp template parameters (no newlines/tabs). */
export function formatProblemSummary(description: string | null | undefined, maxLen = 80): string {
  const singleLine = (description ?? "").replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim();
  if (!singleLine) return "Laptop repair request";
  if (singleLine.length <= maxLen) return singleLine;
  return `${singleLine.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

export function formatBusinessId(prefix: string, year: number, sequence: number): string {
  if (!/^[A-Z]{1,6}$/.test(prefix)) throw new RangeError("Invalid ID prefix");
  return `${prefix}-${year}-${String(sequence).padStart(6, "0")}`;
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

/** Days between two instants (turnaround reporting). */
export function daysBetween(start: Date, end: Date): number {
  return Math.max(0, (end.getTime() - start.getTime()) / 86_400_000);
}
export * from "./sales";
export * from "./attendance";
