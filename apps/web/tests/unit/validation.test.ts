import { describe, expect, it } from "vitest";
import { contactRequestSchema, createBookingSchema, passwordSchema, toFieldErrors, trackServiceSchema } from "@lsc/validation";

const booking = {
  name: "Ravi Kumar",
  phone: "9876543210",
  email: "ravi.kumar@gmail.com",
  brand: "Dell",
  model: "Inspiron 15",
  problemCategory: "display",
  description: "Screen flickers and turns black after a few minutes.",
  preferredDate: "2099-01-15",
  preferredSlot: "11:00",
  preferredLocale: "te",
  whatsappConsent: true,
  termsAccepted: true,
  clientRequestId: "req_12345678",
};

describe("booking validation", () => {
  it("accepts a complete booking and normalizes the phone to E.164", () => {
    const r = createBookingSchema.safeParse(booking);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.phone).toBe("+919876543210");
  });
  it("requires accepting the terms", () => {
    const r = createBookingSchema.safeParse({ ...booking, termsAccepted: false });
    expect(r.success).toBe(false);
    if (!r.success) expect(toFieldErrors(r.error).termsAccepted?.[0]).toBe("validation.consentRequired");
  });
  it("rejects invalid Indian mobile numbers and unknown slots", () => {
    expect(createBookingSchema.safeParse({ ...booking, phone: "12345" }).success).toBe(false);
    expect(createBookingSchema.safeParse({ ...booking, preferredSlot: "13:00" }).success).toBe(false);
  });
  it("returns i18n keys as messages", () => {
    const r = createBookingSchema.safeParse({ ...booking, name: "" });
    expect(r.success).toBe(false);
    if (!r.success) expect(toFieldErrors(r.error).name?.[0]).toMatch(/^validation\./);
  });
});

describe("public forms", () => {
  it("normalizes service codes for tracking", () => {
    const r = trackServiceSchema.safeParse({ serviceCode: " var-2026-000123 ", phone: "9876543210" });
    expect(r.success && r.data.serviceCode).toBe("VAR-2026-000123");
    expect(trackServiceSchema.safeParse({ serviceCode: "123", phone: "9876543210" }).success).toBe(false);
  });
  it("requires a meaningful contact message", () => {
    expect(contactRequestSchema.safeParse({ name: "Asha", phone: "9876543210", message: "hi", clientRequestId: "req_12345678" }).success).toBe(false);
  });
  it("enforces password strength", () => {
    expect(passwordSchema.safeParse("short1").success).toBe(false);
    expect(passwordSchema.safeParse("onlyletterslong").success).toBe(false);
    expect(passwordSchema.safeParse("Strong12345").success).toBe(true);
  });
});
