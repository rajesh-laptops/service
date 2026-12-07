import { describe, expect, it } from "vitest";
import {
  approvalTokenSchema,
  bootstrapAdminSchema,
  completeInvitationSchema,
  contactRequestSchema,
  createBookingSchema,
  createExpenseSchema,
  decideEstimateByTokenSchema,
  emailSchema,
  getEstimateByApprovalTokenSchema,
  createManagedUserSchema,
  passwordSchema,
  registerStaffSchema,
  repairIdDecisionSchema,
  revokeInvitationSchema,
  toFieldErrors,
  trackRepairIdSchema,
  trackServiceSchema,
  updateEstimatedDeliverySchema,
  upsertMediaItemSchema,
  validateInvitationSchema,
} from "@lsc/validation";

const booking = {
  name: "Ravi Kumar",
  phone: "9876543210",
  brand: "Dell",
  model: "Inspiron 15",
  problemCategory: "display",
  serviceType: "drop_off",
  description: "Screen flickers and turns black after a few minutes.",
  preferredDate: "2099-01-15",
  preferredSlot: "11:00",
  preferredLocale: "te",
  whatsappConsent: true,
  termsAccepted: true,
  clientRequestId: "req_12345678",
};

describe("booking validation", () => {
  it("accepts a complete booking without email and normalizes phone to E.164", () => {
    const r = createBookingSchema.safeParse(booking);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.phone).toBe("+919876543210");
      expect(r.data.email).toBeUndefined();
      expect(r.data.serviceType).toBe("drop_off");
    }
  });
  it("accepts optional email when supplied and lowercases it", () => {
    const r = createBookingSchema.safeParse({ ...booking, email: "Ravi.Kumar@GMAIL.com" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.email).toBe("ravi.kumar@gmail.com");
    const e = emailSchema.safeParse("  Admin@RajeshLaptops.IN  ");
    expect(e.success && e.data).toBe("admin@rajeshlaptops.in");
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

describe("public forms, Repair ID tracking & secure approval tokens", () => {
  it("normalizes sequential (RLR-0001) and older Repair IDs and rejects invalid ones", () => {
    const r = trackRepairIdSchema.safeParse({ repairId: " rlr-7k4m-9p2x " });
    expect(r.success && r.data.repairId).toBe("RLR-7K4M-9P2X");
    const seq = trackRepairIdSchema.safeParse({ repairId: " rlr-0042 " });
    expect(seq.success && seq.data.repairId).toBe("RLR-0042");
    expect(trackServiceSchema.safeParse({ repairId: "../etc/passwd" }).success).toBe(false);
    expect(trackRepairIdSchema.safeParse({ repairId: "123" }).success).toBe(false);
  });
  it("validates 32-byte estimate approval tokens and rejects short or malformed tokens", () => {
    const validToken = "a".repeat(43);
    expect(approvalTokenSchema.safeParse(validToken).success).toBe(true);
    expect(approvalTokenSchema.safeParse("short-token").success).toBe(false);
    expect(approvalTokenSchema.safeParse("!".repeat(43)).success).toBe(false);
    expect(getEstimateByApprovalTokenSchema.safeParse({ token: validToken }).success).toBe(true);
    expect(decideEstimateByTokenSchema.safeParse({ token: validToken, decision: "approve", note: "Please proceed" }).success).toBe(true);
    expect(decideEstimateByTokenSchema.safeParse({ token: validToken, decision: "cancel" }).success).toBe(false);
  });
  it("requires a single-use approvalToken for Repair ID estimate decisions", () => {
    const missingToken = repairIdDecisionSchema.safeParse({
      repairId: "RLR-7K4M-9P2X",
      estimateId: "est_123456",
      version: 1,
      decision: "approve",
    });
    expect(missingToken.success).toBe(false);

    const ok = repairIdDecisionSchema.safeParse({
      repairId: "RLR-7K4M-9P2X",
      estimateId: "est_123456",
      version: 1,
      decision: "approve",
      approvalToken: "a".repeat(32),
    });
    expect(ok.success).toBe(true);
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

describe("admin bootstrap, media gallery & expenses validation", () => {
  it("validates initial admin onboarding and checks password confirmation", () => {
    const base = {
      displayName: "Rajesh Admin",
      email: "admin@example.com",
      password: "StrongPassword12",
      confirmPassword: "StrongPassword12",
      businessName: "Rajesh Laptop Repairs",
      businessEmail: "desk@example.com",
      businessPhone: "9182457516",
      address: "Ground Floor, Sai Shikara Plaza, Karimnagar",
    };
    expect(bootstrapAdminSchema.safeParse(base).success).toBe(true);
    expect(bootstrapAdminSchema.safeParse({ ...base, confirmPassword: "DifferentPassword1" }).success).toBe(false);
  });

  it("validates official Instagram URLs, external HTTPS URLs, and legacy relative paths while rejecting unsafe schemes", () => {
    expect(
      upsertMediaItemSchema.safeParse({
        type: "instagram",
        title: "Motherboard rework",
        instagramUrl: "https://www.instagram.com/reel/C8AbCdEf123/",
      }).success,
    ).toBe(true);
    expect(
      upsertMediaItemSchema.safeParse({
        type: "instagram",
        title: "Invalid link",
        instagramUrl: "https://example.com/fake",
      }).success,
    ).toBe(false);
    expect(
      upsertMediaItemSchema.safeParse({
        type: "photo",
        title: "Workshop bench",
        storagePath: "gallery/item123/bench.jpg",
      }).success,
    ).toBe(true);
    expect(
      upsertMediaItemSchema.safeParse({
        type: "photo",
        title: "External CDN photo",
        storagePath: "https://res.cloudinary.com/demo/image/upload/v1/gallery/bench.jpg",
      }).success,
    ).toBe(true);
    expect(
      upsertMediaItemSchema.safeParse({
        type: "photo",
        title: "Unsafe scheme",
        storagePath: "javascript:alert(1)",
      }).success,
    ).toBe(false);
    expect(
      upsertMediaItemSchema.safeParse({
        type: "photo",
        title: "Insecure HTTP",
        storagePath: "http://example.com/photo.jpg",
      }).success,
    ).toBe(false);
  });

  it("validates expense entries", () => {
    expect(
      createExpenseSchema.safeParse({
        date: "2026-05-01",
        category: "parts_purchase",
        title: "NVMe SSD batch",
        amountPaise: 450000,
        method: "upi",
        clientRequestId: "exp_12345678",
      }).success,
    ).toBe(true);
  });
});

describe("staff invitation & ETA validation", () => {
  it("accepts optional staff metadata and delivery channel flags on createManagedUserSchema", () => {
    const res = createManagedUserSchema.safeParse({
      role: "staff",
      displayName: "Kiran Tech",
      email: "kiran@example.com",
      phone: "9876543210",
      designation: "senior_technician",
      department: "Board Repair",
      employeeId: "RLR-EMP-04",
      joiningDate: "2026-06-01",
      invitationMessage: "Welcome to the workshop team.",
      sendWhatsApp: true,
      sendEmail: true,
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.phone).toBe("+919876543210");
      expect(res.data.employeeId).toBe("RLR-EMP-04");
      expect(res.data.sendWhatsApp).toBe(true);
      expect(res.data.sendEmail).toBe(true);
    }
  });

  it("validates invitation pre-check, revocation, and completion with optional email match", () => {
    expect(validateInvitationSchema.safeParse({ token: "short" }).success).toBe(false);
    expect(validateInvitationSchema.safeParse({ token: "x".repeat(32) }).success).toBe(true);
    expect(revokeInvitationSchema.safeParse({ uid: "staff_uid_123", reason: "Wrong email" }).success).toBe(true);
    expect(
      completeInvitationSchema.safeParse({
        token: "x".repeat(32),
        password: "StrongPassword12",
        email: "kiran@example.com",
      }).success,
    ).toBe(true);
  });

  it("blocks role tampering on registerStaffSchema", () => {
    const tampered = registerStaffSchema.safeParse({
      displayName: "Suresh",
      email: "suresh@example.com",
      password: "StrongPassword12",
      designation: "technician",
      role: "admin",
    });
    expect(tampered.success).toBe(false);
  });

  it("validates estimated delivery date updates and clears", () => {
    expect(updateEstimatedDeliverySchema.safeParse({ serviceId: "srv_123", estimatedDeliveryDate: "2026-07-20" }).success).toBe(true);
    expect(updateEstimatedDeliverySchema.safeParse({ serviceId: "srv_123", estimatedDeliveryDate: null, reason: "Awaiting part" }).success).toBe(true);
    expect(updateEstimatedDeliverySchema.safeParse({ serviceId: "srv_123", estimatedDeliveryDate: "20/07/2026" }).success).toBe(false);
  });
});

