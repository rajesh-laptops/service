import {
  canTransitionService,
  computeAttendance,
  extractCustomerFirstName,
  formatProblemSummary,
  maskIdentifier,
  parseClock,
  sanitizePermissions,
  whatsappNotificationEligibility,
} from "@lsc/business-rules";
import {
  buildStaffInvitationEmail,
  generateRepairId,
  getEmailProviderStatus,
  inviteUrlFor,
  sendTransactionalEmail,
  trackingPathFor,
  trackingUrlFor,
  validateDefaultTemplates,
} from "@lsc/server";
import { describe, expect, it } from "vitest";

describe("customer workflow helpers & repair IDs", () => {
  it("generates unique, unpredictable RLR-XXXX-XXXX Repair IDs", () => {
    const ids = new Set(Array.from({ length: 50 }, () => generateRepairId()));
    expect(ids.size).toBe(50);
    for (const id of ids) {
      expect(id).toMatch(/^RLR-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    }
  });

  it("builds safe tracking and invitation URLs", () => {
    expect(trackingPathFor("RLR-7K4M-9P2X")).toBe("/track?id=RLR-7K4M-9P2X");
    expect(trackingPathFor("RLR-7K4M-9P2X", "tok_123")).toBe("/track?id=RLR-7K4M-9P2X&approvalToken=tok_123");
    expect(trackingUrlFor("RLR-7K4M-9P2X")).toContain("/track?id=RLR-7K4M-9P2X");
    expect(inviteUrlFor("/invite/abc_token")).toContain("/invite/abc_token");
  });

  it("protects customer PII with first-name extraction, masking, and problem truncation", () => {
    expect(extractCustomerFirstName("Ravi Kumar Sharma")).toBe("Ravi");
    expect(extractCustomerFirstName("   ")).toBe("Customer");
    expect(maskIdentifier("PF3X99821")).toBe("•••••9821");
    expect(maskIdentifier("1234")).toBe("••••");
    expect(maskIdentifier("")).toBe("");
    expect(formatProblemSummary("Screen flickers badly", 10)).toBe("Screen fl…");
  });
});

describe("WhatsApp template registry & honest email provider", () => {
  it("validates every default en/te/hi template with zero variable mismatches", () => {
    const check = validateDefaultTemplates();
    expect(check.valid).toBe(true);
    expect(check.issues).toEqual([]);
  });

  it("escapes HTML in staff invitation emails and never fakes delivery when unconfigured", async () => {
    const prevProvider = process.env.EMAIL_PROVIDER;
    const prevResend = process.env.RESEND_API_KEY;
    const prevWebhook = process.env.EMAIL_WEBHOOK_URL;
    delete process.env.EMAIL_PROVIDER;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_WEBHOOK_URL;
    try {
      const status = getEmailProviderStatus();
      expect(status.configured).toBe(false);
      expect(status.provider).toBeNull();

      const content = buildStaffInvitationEmail({
        staffName: "<b>Kiran</b>",
        designationLabel: "Senior Technician",
        invitationLink: "https://example.com/invite/token123",
        expiryDate: "2026-07-01 10:00",
        invitationMessage: "Use <script>alert(1)</script> carefully",
      });
      expect(content.html).not.toContain("<script>");
      expect(content.html).toContain("&lt;b&gt;Kiran&lt;/b&gt;");
      expect(content.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");

      const res = await sendTransactionalEmail({ to: "kiran@example.com", ...content });
      expect(res.status).toBe("not_configured");
    } finally {
      if (prevProvider !== undefined) process.env.EMAIL_PROVIDER = prevProvider;
      if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
      if (prevWebhook !== undefined) process.env.EMAIL_WEBHOOK_URL = prevWebhook;
    }
  });
});

describe("staff attendance, transitions, and RBAC regression checks", () => {
  it("computes late status and worked minutes accurately", () => {
    const calc = computeAttendance(parseClock("10:25"), parseClock("18:55"), parseClock("10:00"), 15);
    expect(calc.late).toBe(true);
    expect(calc.workedMinutes).toBe(510);
  });

  it("preserves service workflow transition guards and RBAC permission sanitization", () => {
    const ctx = {
      hasApprovedEstimate: false,
      testingPassed: false,
      repairDeclined: false,
      chargesTotalPaise: 0,
      netPaidPaise: 0,
      intakeCompleted: true,
    };
    expect(canTransitionService("ASSIGNED_TO_TECHNICIAN", "DIAGNOSIS_IN_PROGRESS", ctx).ok).toBe(true);
    expect(canTransitionService("DIAGNOSIS_PENDING", "DELIVERED", ctx).ok).toBe(false);
    expect(sanitizePermissions(["services.view", "not.a.perm", "services.view"])).toEqual(["services.view"]);
  });

  it("respects WhatsApp consent and STOP opt-out unconditionally", () => {
    const base = {
      configured: true,
      eventEnabled: true,
      consent: "granted" as const,
      optedOut: false,
      phoneValid: true,
      templateStatus: "APPROVED" as const,
      templateEnabled: true,
    };
    expect(whatsappNotificationEligibility({ ...base, optedOut: true })).toMatchObject({
      ok: false,
      code: "OPTED_OUT",
    });
    expect(whatsappNotificationEligibility(base)).toEqual({ ok: true });
  });
});
