import { describe, expect, it } from "vitest";
import {
  calculateEstimate,
  canTransitionBooking,
  canTransitionService,
  computeAttendance,
  dealerBalance,
  detectConsentKeyword,
  formatBusinessId,
  isRuleFailure,
  isServiceWindowOpen,
  netPaid,
  paymentStatusFor,
  applyStockMovement,
  shouldApplyMessageStatus,
  validatePayment,
  validateRefund,
  whatsappNotificationEligibility,
} from "@lsc/business-rules";

const ctx = { holdFromStatus: null, hasApprovedEstimate: false, testingPassed: false, repairDeclined: false, chargesTotalPaise: 0, netPaidPaise: 0, intakeCompleted: true };

describe("service lifecycle", () => {
  it("blocks repair before approval and allows it after", () => {
    expect(canTransitionService("APPROVED", "REPAIR_PENDING", ctx).ok).toBe(false);
    expect(canTransitionService("APPROVED", "REPAIR_PENDING", { ...ctx, hasApprovedEstimate: true }).ok).toBe(true);
  });
  it("requires passed testing before ready for collection", () => {
    const r = canTransitionService("TESTING_PASSED", "READY_FOR_COLLECTION", ctx);
    expect(r.ok).toBe(false);
    expect(canTransitionService("TESTING_PASSED", "READY_FOR_COLLECTION", { ...ctx, testingPassed: true }).ok).toBe(true);
  });
  it("never blocks delivery because of an unpaid balance", () => {
    const owing = { ...ctx, chargesTotalPaise: 10000, netPaidPaise: 4000 };
    // Handover is not blocked by an unpaid balance (payment is recorded separately afterwards).
    expect(canTransitionService("PAID", "DELIVERED", owing).ok).toBe(true);
    expect(canTransitionService("PAID", "DELIVERED", owing, true).ok).toBe(true);
  });
  it("never allows jumps outside the transition graph, even with override", () => {
    expect(canTransitionService("SERVICE_CREATED", "DELIVERED", ctx, true).ok).toBe(false);
  });
  it("resumes ON_HOLD only to the status it was held from", () => {
    const held = { ...ctx, holdFromStatus: "REPAIR_IN_PROGRESS" as const };
    expect(canTransitionService("ON_HOLD", "REPAIR_IN_PROGRESS", held).ok).toBe(true);
    expect(canTransitionService("ON_HOLD", "TESTING_PASSED", held).ok).toBe(false);
  });
  it("derives payment status in the collection phase", () => {
    expect(paymentStatusFor("READY_FOR_COLLECTION", 10000, 0)).toBe("READY_FOR_COLLECTION");
    expect(paymentStatusFor("READY_FOR_COLLECTION", 10000, 2500)).toBe("PARTIALLY_PAID");
    expect(paymentStatusFor("PARTIALLY_PAID", 10000, 10000)).toBe("PAID");
    expect(paymentStatusFor("REPAIR_IN_PROGRESS", 10000, 10000)).toBe("REPAIR_IN_PROGRESS");
  });
  it("allows full refund transition from PAID back to PAYMENT_PENDING and PARTIALLY_PAID", () => {
    expect(canTransitionService("PAID", "PAYMENT_PENDING", ctx).ok).toBe(true);
    expect(canTransitionService("PAID", "PARTIALLY_PAID", ctx).ok).toBe(true);
    expect(paymentStatusFor("PAID", 10000, 0)).toBe("PAYMENT_PENDING");
    expect(paymentStatusFor("PAID", 10000, 3000)).toBe("PARTIALLY_PAID");
  });
  it("guards booking transitions", () => {
    expect(canTransitionBooking("NEW", "CONFIRMED").ok).toBe(true);
    expect(canTransitionBooking("CONVERTED_TO_SERVICE", "NEW").ok).toBe(false);
  });
});

describe("money", () => {
  it("calculates estimates in integer paise with 18% GST, half-up", () => {
    const t = calculateEstimate([{ quantity: 1, unitPricePaise: 120000 }, { quantity: 2, unitPricePaise: 20000 }], 0, 1800);
    expect(t).toEqual({ subtotalPaise: 160000, discountPaise: 0, taxablePaise: 160000, taxPaise: 28800, totalPaise: 188800 });
    expect(calculateEstimate([{ quantity: 1, unitPricePaise: 333 }], 0, 1800).taxPaise).toBe(60);
  });
  it("rejects a discount larger than the subtotal and fractional paise", () => {
    expect(() => calculateEstimate([{ quantity: 1, unitPricePaise: 100 }], 200, 0)).toThrow();
    expect(() => calculateEstimate([{ quantity: 1, unitPricePaise: 10.5 }], 0, 0)).toThrow();
  });
  it("nets payments, refunds and reversals and ignores pending ones", () => {
    expect(netPaid([
      { type: "PAYMENT", amountPaise: 5000, status: "COMPLETED" },
      { type: "REFUND", amountPaise: 1000, status: "COMPLETED" },
      { type: "PAYMENT", amountPaise: 9999, status: "PENDING" },
    ])).toBe(4000);
  });
  it("validates payment and refund amounts", () => {
    expect(validatePayment(6000, 10000, 5000, false).ok).toBe(false);
    expect(validatePayment(6000, 10000, 5000, true).ok).toBe(true);
    expect(validatePayment(0, 10000, 0, false).ok).toBe(false);
    expect(validateRefund(6000, 5000).ok).toBe(false);
  });
  it("derives the dealer balance from the ledger", () => {
    expect(dealerBalance([{ type: "CHARGE", amountPaise: 10000 }, { type: "PAYMENT", amountPaise: 4000 }])).toBe(6000);
  });
});

describe("inventory and attendance", () => {
  it("never lets stock go negative", () => {
    const r = applyStockMovement({ stock: 1, reserved: 0 }, "STOCK_OUT", 2);
    expect(isRuleFailure(r)).toBe(true);
    const ok = applyStockMovement({ stock: 5, reserved: 0 }, "STOCK_IN", 3);
    expect(isRuleFailure(ok) ? null : ok.stock).toBe(8);
  });
  it("marks late check-ins after the grace period", () => {
    expect(computeAttendance(10 * 60 + 20, 19 * 60, 10 * 60, 15)).toEqual({ late: true, workedMinutes: 520 });
    expect(computeAttendance(10 * 60 + 10, null, 10 * 60, 15)).toEqual({ late: false, workedMinutes: 0 });
  });
});

describe("whatsapp rules", () => {
  const base = { configured: true, eventEnabled: true, consent: "granted" as const, optedOut: false, phoneValid: true, templateStatus: "APPROVED" as const, templateEnabled: true };
  it("sends only with consent, configuration and an approved template", () => {
    expect(whatsappNotificationEligibility(base).ok).toBe(true);
    expect(whatsappNotificationEligibility({ ...base, optedOut: true }).ok).toBe(false);
    expect(whatsappNotificationEligibility({ ...base, consent: "unknown" }).ok).toBe(false);
    expect(whatsappNotificationEligibility({ ...base, configured: false }).ok).toBe(false);
    expect(whatsappNotificationEligibility({ ...base, templateStatus: "PENDING" }).ok).toBe(false);
  });
  it("detects STOP/START in English, Telugu and Hindi", () => {
    expect(detectConsentKeyword(" STOP ")).toBe("opt_out");
    expect(detectConsentKeyword("ఆపు")).toBe("opt_out");
    expect(detectConsentKeyword("बंद करें")).toBe("opt_out");
    expect(detectConsentKeyword("start")).toBe("opt_in");
    expect(detectConsentKeyword("please stop by tomorrow")).toBeNull();
  });
  it("enforces the 24-hour customer service window", () => {
    const now = new Date("2026-11-30T12:00:00Z");
    expect(isServiceWindowOpen(new Date("2026-11-29T13:00:00Z"), now)).toBe(true);
    expect(isServiceWindowOpen(new Date("2026-11-29T11:00:00Z"), now)).toBe(false);
    expect(isServiceWindowOpen(null, now)).toBe(false);
  });
  it("applies message statuses only forward", () => {
    expect(shouldApplyMessageStatus("delivered", "sent")).toBe(false);
    expect(shouldApplyMessageStatus("sent", "read")).toBe(true);
    expect(shouldApplyMessageStatus("failed", "delivered")).toBe(false);
  });
  it("formats business ids", () => {
    expect(formatBusinessId("VAR", 2026, 42)).toBe("VAR-2026-000042");
    expect(() => formatBusinessId("var", 2026, 1)).toThrow();
  });
});
