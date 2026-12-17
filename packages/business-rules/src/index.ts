/**
 * @lsc/business-rules — pure, framework-free business logic. The server enforces these
 * rules on every command; the UI uses the same functions only to decide what to show.
 * Money is always integer paise.
 */
import {
  PERMISSIONS,
  type AccountStatus,
  type BookingStatus,
  type DealerTxnType,
  type InventoryTxnType,
  type Permission,
  type ServiceStatus,
  type SubmissionStatus,
  type UserRole,
  STAFF_ALWAYS_PERMISSIONS,
} from "@lsc/constants";
import { REPAIR_STAGES, repairStageOf, STAGE_STATUS, type RepairStage } from "./whatsapp";

/* ================================ results ================================== */

export type RuleFailure = { ok: false; code: string; message: string };
export type RuleResult = { ok: true } | RuleFailure;
const ok: RuleResult = { ok: true };
const fail = (code: string, message: string): RuleFailure => ({ ok: false, code, message });

/* ========================= service job state machine ======================== */

export const SERVICE_TRANSITIONS: Record<ServiceStatus, readonly ServiceStatus[]> = {
  SERVICE_CREATED: ["LAPTOP_RECEIVED"],
  LAPTOP_RECEIVED: ["INTAKE_COMPLETED"],
  // Technician assignment is optional: the owner can go straight to diagnosis.
  INTAKE_COMPLETED: ["ASSIGNED_TO_TECHNICIAN", "DIAGNOSIS_PENDING", "DIAGNOSIS_IN_PROGRESS"],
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

/** Statuses a shop-owner stage change may pass through (never parks a job on hold / cancelled / rejected). */
const STAGE_PATH_EXCLUDED: readonly ServiceStatus[] = ["ON_HOLD", "CANCELLED", "REJECTED", "TESTING_FAILED", "PARTS_REQUIRED", "PARTS_ORDERED", "PARTS_RECEIVED", "WARRANTY_ACTIVE", "CLOSED", "REOPENED"];

/**
 * Shortest chain of allowed status changes from `from` to the first status in the requested stage
 * (e.g. RECEIVED → … → DELIVERED). Every step is still validated and recorded by the server.
 * Stages only move forward. Returns [] when the job is already in that stage, null when the stage
 * can't be reached that way (going back needs the full repair screen, e.g. reopen).
 */
export function stagePath(from: ServiceStatus, stage: RepairStage): ServiceStatus[] | null {
  const current = repairStageOf(from);
  if (current === stage) return [];
  if (current && REPAIR_STAGES.indexOf(stage) < REPAIR_STAGES.indexOf(current)) return null;
  const preferred = STAGE_STATUS[stage];
  const prev = new Map<ServiceStatus, ServiceStatus | null>([[from, null]]);
  const queue: ServiceStatus[] = [from];
  while (queue.length) {
    const cur = queue.shift()!;
    // Explore the stage's main status first so ties resolve to it.
    const nexts = [...SERVICE_TRANSITIONS[cur]].sort((a, b) => Number(b === preferred) - Number(a === preferred));
    for (const n of nexts) {
      if (prev.has(n) || STAGE_PATH_EXCLUDED.includes(n)) continue;
      prev.set(n, cur);
      if (n === preferred || repairStageOf(n) === stage) {
        const path: ServiceStatus[] = [];
        for (let at: ServiceStatus | null = n; at && at !== from; at = prev.get(at) ?? null) path.unshift(at);
        return path;
      }
      queue.push(n);
    }
  }
  return null;
}

/**
 * Shortest chain of allowed status changes from `from` to exactly `to` (the "Change status" dialog).
 * Never passes through on-hold / cancelled / failure states unless that is the target itself.
 */
export function statusPath(from: ServiceStatus, to: ServiceStatus): ServiceStatus[] | null {
  if (from === to) return [];
  const prev = new Map<ServiceStatus, ServiceStatus | null>([[from, null]]);
  const queue: ServiceStatus[] = [from];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const n of SERVICE_TRANSITIONS[cur]) {
      if (prev.has(n) || (n !== to && STAGE_PATH_EXCLUDED.includes(n))) continue;
      prev.set(n, cur);
      if (n === to) {
        const path: ServiceStatus[] = [];
        for (let at: ServiceStatus | null = n; at && at !== from; at = prev.get(at) ?? null) path.unshift(at);
        return path;
      }
      queue.push(n);
    }
  }
  return null;
}

/**
 * How a "Change status" request is carried out:
 *  - walk: the target is reachable forward; every step in between is recorded (a direct step is a 1-step walk)
 *  - correction: not reachable forward (e.g. moving back a step); only an admin may do this, with an audit entry
 *  - blocked: staff asked for a move the workflow does not allow
 */
export type StatusChangePlan = { kind: "walk"; path: ServiceStatus[] } | { kind: "correction" } | { kind: "blocked" };
export function planStatusChange(from: ServiceStatus, to: ServiceStatus, isAdmin: boolean, holdFromStatus: ServiceStatus | null = null): StatusChangePlan {
  if (from === to) return { kind: "walk", path: [] };
  if (from === "ON_HOLD") {
    if (holdFromStatus && (to === holdFromStatus)) return { kind: "walk", path: [to] };
    return isAdmin ? { kind: "correction" } : { kind: "blocked" };
  }
  if ((to === "ON_HOLD" || to === "CANCELLED") && !FINAL_STATES.includes(from)) return { kind: "walk", path: [to] };
  const path = statusPath(from, to);
  if (path) return { kind: "walk", path };
  return isAdmin ? { kind: "correction" } : { kind: "blocked" };
}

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

/** A staff member's stored permissions plus the ones every staff member always has. */
export function effectiveStaffPermissions(input: readonly string[]): Permission[] {
  return sanitizePermissions([...input, ...STAFF_ALWAYS_PERMISSIONS]);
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
export * from "./whatsapp";

/* ============================ product invoices ============================= */

export const GST_RATES_BPS = [0, 500, 1200, 1800, 2800] as const;
export const INVOICE_PAYMENT_STATUSES = ["paid", "partial", "unpaid"] as const;
export type InvoicePaymentStatus = (typeof INVOICE_PAYMENT_STATUSES)[number];

export interface InvoiceItemInput {
  productName: string;
  brand?: string | null;
  model?: string | null;
  quantity: number;
  unitPricePaise: number;
  discountPaise?: number;
}
export interface InvoiceItemLine extends InvoiceItemInput {
  brand: string;
  model: string | null;
  discountPaise: number;
  grossPaise: number;
  amountPaise: number;
}
export interface InvoiceTotals {
  items: InvoiceItemLine[];
  subtotalPaise: number;
  discountPaise: number;
  taxableValuePaise: number;
  gstRateBps: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  totalPaise: number;
}

/**
 * Invoice arithmetic in integer paise (never floating rupees). GST is added on the discounted
 * (taxable) value and split equally into CGST + SGST (intra-state).
 */
export function computeInvoiceTotals(items: readonly InvoiceItemInput[], gstRateBps: number): InvoiceTotals {
  if (!items.length) throw new Error("At least one item is required.");
  if (!(GST_RATES_BPS as readonly number[]).includes(gstRateBps)) throw new Error("Unsupported GST rate.");
  const lines = items.map((it) => {
    if (!Number.isInteger(it.quantity) || it.quantity < 1) throw new Error("Quantity must be a whole number of at least 1.");
    if (!Number.isInteger(it.unitPricePaise) || it.unitPricePaise < 0) throw new Error("Unit price must be a positive amount.");
    const discountPaise = it.discountPaise ?? 0;
    const grossPaise = it.quantity * it.unitPricePaise;
    if (!Number.isInteger(discountPaise) || discountPaise < 0 || discountPaise > grossPaise) throw new Error(`Discount on “${it.productName}” can't be more than its price.`);
    return { ...it, brand: it.brand?.trim() ?? "", model: it.model?.trim() || null, discountPaise, grossPaise, amountPaise: grossPaise - discountPaise };
  });
  const subtotalPaise = lines.reduce((s, l) => s + l.grossPaise, 0);
  const discountPaise = lines.reduce((s, l) => s + l.discountPaise, 0);
  const taxableValuePaise = subtotalPaise - discountPaise;
  const taxPaise = Math.round((taxableValuePaise * gstRateBps) / 10_000);
  const cgstPaise = Math.floor(taxPaise / 2);
  return { items: lines, subtotalPaise, discountPaise, taxableValuePaise, gstRateBps, taxPaise, cgstPaise, sgstPaise: taxPaise - cgstPaise, totalPaise: taxableValuePaise + taxPaise };
}

/** Paid / partial / unpaid must agree with the amount received. Returns the amount paid. */
export function resolveInvoicePayment(status: InvoicePaymentStatus, totalPaise: number, paidPaise?: number | null): number {
  if (status === "paid") return totalPaise;
  if (status === "unpaid") return 0;
  if (totalPaise <= 0) throw new Error("Partial payment requires a total greater than ₹0.");
  const p = paidPaise ?? 0;
  if (!Number.isInteger(p) || p <= 0 || p >= totalPaise) throw new Error("For a partial payment, enter an amount more than ₹0 and less than the total.");
  return p;
}
