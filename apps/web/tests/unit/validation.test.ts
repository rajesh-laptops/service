import {
  businessProfileSchema,
  customerSchema,
  indianMobileSchema,
  isValidIndianMobile,
  normalizeIndianMobile,
  staffSchema,
  toFieldErrors,
  whatsappConfigSchema,
  workingHoursDaySchema,
} from "@lsc/validation";

describe("indian mobile validation", () => {
  it.each(["9876543210", "+91 98765 43210", "+919876543210", "09876543210", "98765-43210"])(
    "accepts %s and normalizes to E.164",
    (input) => {
      expect(indianMobileSchema.parse(input)).toBe("+919876543210");
    },
  );
  it.each(["", "12345", "5876543210", "98765432101", "abcdefghij"])("rejects %s", (input) => {
    expect(isValidIndianMobile(input)).toBe(false);
  });
  it("normalizes prefixes", () => {
    expect(normalizeIndianMobile("+91-98765 43210")).toBe("9876543210");
  });
  it("emits translation keys as messages", () => {
    const r = indianMobileSchema.safeParse("123");
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe("validation.invalidPhone");
  });
});

describe("business profile schema", () => {
  const valid = {
    businessName: "Sri Sai Laptop Care",
    phone: "9876543210",
    email: "owner@example.com",
    address: "12-3, MG Road",
    city: "Vijayawada",
    state: "Andhra Pradesh",
    pincode: "520010",
    gstin: "",
    defaultLocale: "te",
    timezone: "Asia/Kolkata",
    currency: "INR",
  };
  it("accepts a valid profile and strips empty optional values", () => {
    const out = businessProfileSchema.parse(valid);
    expect(out.gstin).toBeUndefined();
    expect(out.phone).toBe("+919876543210");
  });
  it("reports field errors with keys", () => {
    const r = businessProfileSchema.safeParse({
      ...valid,
      businessName: "",
      pincode: "0123",
      email: "bad",
      gstin: "XYZ",
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const fe = toFieldErrors(r.error);
      expect(fe.businessName).toContain("validation.required");
      expect(fe.pincode).toContain("validation.invalidPincode");
      expect(fe.email).toContain("validation.invalidEmail");
      expect(fe.gstin).toContain("validation.invalidGstin");
    }
  });
  it("accepts a valid GSTIN", () => {
    expect(businessProfileSchema.safeParse({ ...valid, gstin: "37ABCDE1234F1Z5" }).success).toBe(
      true,
    );
  });
  it("rejects a non-IST timezone", () => {
    expect(businessProfileSchema.safeParse({ ...valid, timezone: "UTC" }).success).toBe(false);
  });
});

describe("whatsapp config schema", () => {
  it("accepts numeric Meta ids and defaults the API version", () => {
    const out = whatsappConfigSchema.parse({
      phoneNumberId: "123456789012345",
      businessAccountId: "987654321098765",
    });
    expect(out.apiVersion).toMatch(/^v\d+\.\d$/);
  });
  it("rejects non-numeric ids and bad versions", () => {
    const r = whatsappConfigSchema.safeParse({
      phoneNumberId: "abc",
      businessAccountId: "1",
      apiVersion: "21",
    });
    expect(r.success).toBe(false);
  });
  it("never accepts an access token field when strict", () => {
    const r = whatsappConfigSchema.strict().safeParse({
      phoneNumberId: "123456789012",
      businessAccountId: "123456789012",
      accessToken: "EAAB...",
    });
    expect(r.success).toBe(false);
  });
});

describe("staff, customer and working hours schemas", () => {
  it("validates staff", () => {
    expect(
      staffSchema.safeParse({
        name: "Sai Teja",
        phone: "9123456789",
        staffRole: "technician",
        joinedAt: "2026-01-15",
      }).success,
    ).toBe(true);
    expect(
      staffSchema.safeParse({
        name: "S",
        phone: "9123456789",
        staffRole: "owner",
        joinedAt: "15/01/2026",
      }).success,
    ).toBe(false);
  });
  it("validates customer", () => {
    expect(
      customerSchema.safeParse({
        name: "Ravi",
        phone: "9000000001",
        preferredLocale: "hi",
        whatsappOptIn: true,
        email: "",
      }).success,
    ).toBe(true);
  });
  it("requires closing time after opening time when open", () => {
    expect(
      workingHoursDaySchema.safeParse({ day: 1, open: true, from: "19:00", to: "09:00" }).success,
    ).toBe(false);
    expect(
      workingHoursDaySchema.safeParse({ day: 0, open: false, from: "19:00", to: "09:00" }).success,
    ).toBe(true);
  });
});
