import { describe, expect, it } from "vitest";
import { SERVICE_TRANSITIONS, netPaid } from "@lsc/business-rules";
import {
  DEFAULT_APPROVAL_TOKEN_TTL_HOURS,
  COMMANDS,
  DEFAULT_TEMPLATES,
  trackingPathFor,
  computeApprovalTokenExpiry,
  randomToken,
  selectApprovedTemplate,
  sha256,
} from "@lsc/server";
import type { WhatsAppTemplateDoc } from "@lsc/shared-types";
import { BUSINESS_DEFAULTS, resolveBusinessInfo } from "@/config/business";
import { adminRouteAccess } from "@/config/navigation";
import { clientIp } from "@/lib/api/server";
import { verifyCronAuth } from "@/lib/cron/auth";
import { repairIdDecisionSchema } from "@lsc/validation";
import { getMediaStorageStatus } from "@/lib/storage/provider";

describe("Phase 2 security: command registry & bootstrap hardening", () => {
  it("Repair ID alone never authorizes an estimate decision: a single-use approval token is required", () => {
    expect(COMMANDS.decideEstimateByRepairId!.access).toEqual({ kind: "public" });
    const base = { repairId: "RLR-7K4M-9P2X", estimateId: "est_123456", version: 1, decision: "approve" };
    expect(repairIdDecisionSchema.safeParse(base).success).toBe(false);
    expect(repairIdDecisionSchema.safeParse({ ...base, approvalToken: randomToken(32) }).success).toBe(true);
    // Staff must hold estimate permissions to issue or revoke approval links.
    expect(COMMANDS.issueEstimateApprovalToken!.access).toMatchObject({ kind: "user", roles: ["admin", "staff"] });
  });

  it("generates >=32-byte cryptographically random approval tokens and deterministic SHA-256 hashes", () => {
    const tokenA = randomToken(32);
    const tokenB = randomToken(32);
    expect(tokenA).toMatch(/^[A-Za-z0-9_-]{43,}$/);
    expect(tokenB).toMatch(/^[A-Za-z0-9_-]{43,}$/);
    expect(tokenA).not.toBe(tokenB);
    expect(sha256(tokenA)).toMatch(/^[a-f0-9]{64}$/);
    expect(sha256(tokenA)).not.toBe(tokenA);
    expect(sha256(tokenA)).toBe(sha256(tokenA));
  });

  it("caps estimate approval token expiry at the earlier of 72h or estimate validUntil", () => {
    const now = new Date(Date.UTC(2026, 4, 10, 10, 0, 0));
    const ttlMs = DEFAULT_APPROVAL_TOKEN_TTL_HOURS * 3600_000;
    const farFuture = computeApprovalTokenExpiry("2026-05-30", DEFAULT_APPROVAL_TOKEN_TTL_HOURS, now);
    expect(farFuture.toMillis()).toBe(now.getTime() + ttlMs);

    const sooner = computeApprovalTokenExpiry("2026-05-11", DEFAULT_APPROVAL_TOKEN_TTL_HOURS, now);
    expect(sooner.toMillis()).toBeLessThan(now.getTime() + ttlMs);
    expect(sooner.toMillis()).toBeGreaterThan(now.getTime());
    expect(() => computeApprovalTokenExpiry("2026-05-09", DEFAULT_APPROVAL_TOKEN_TTL_HOURS, now)).toThrow();

    expect(trackingPathFor("rlr-7k4m-9p2x", "tok")).toBe("/track?id=RLR-7K4M-9P2X&approvalToken=tok");
  });
});

describe("Phase 2 security: admin route authorization & IP resolution", () => {
  it("marks /admin/staff/register as admin-only and protects restricted admin routes by permission", () => {
    expect(adminRouteAccess("/admin/staff/register")).toEqual({ adminOnly: true });
    expect(adminRouteAccess("/admin/users")).toEqual({ permission: "users.manage" });
    expect(adminRouteAccess("/admin/settings")).toEqual({ permission: "settings.manage" });
    expect(adminRouteAccess("/admin/dealers")).toEqual({ permission: "dealers.view" });
    expect(adminRouteAccess("/admin/inventory")).toEqual({ permission: "inventory.view" });
    expect(adminRouteAccess("/admin/payments")).toEqual({ permission: "payments.view" });
  });

  it("prefers x-vercel-forwarded-for over spoofable x-forwarded-for", () => {
    const req1 = new Request("https://example.com", {
      headers: {
        "x-vercel-forwarded-for": "203.0.113.10, 10.0.0.1",
        "x-real-ip": "198.51.100.2",
        "x-forwarded-for": "192.0.2.99",
      },
    });
    expect(clientIp(req1)).toBe("203.0.113.10");

    const req2 = new Request("https://example.com", {
      headers: {
        "x-real-ip": "198.51.100.2",
        "x-forwarded-for": "192.0.2.99",
      },
    });
    expect(clientIp(req2)).toBe("198.51.100.2");

    const req3 = new Request("https://example.com", {
      headers: { "x-forwarded-for": "192.0.2.99, 10.0.0.2" },
    });
    expect(clientIp(req3)).toBe("192.0.2.99");
  });
});

describe("Phase 2 WhatsApp template enforcement & customer copy", () => {
  function tpl(overrides: Partial<WhatsAppTemplateDoc>): WhatsAppTemplateDoc {
    return {
      id: "tpl_1",
      name: "Estimate sent",
      event: "estimate_sent",
      language: "en",
      metaName: "lsc_estimate_sent",
      category: "UTILITY",
      header: null,
      body: "Hello {{1}}",
      footer: null,
      variables: ["customer_name"],
      approvalStatus: "APPROVED",
      enabled: true,
      createdAt: { toMillis: () => 1777593600000, toDate: () => new Date("2026-05-01T00:00:00Z") },
      updatedAt: { toMillis: () => 1777593600000, toDate: () => new Date("2026-05-01T00:00:00Z") },
      createdBy: "system",
      ...overrides,
    };
  }

  it("only selects enabled Meta-APPROVED templates and never falls back to unapproved ones", () => {
    const tePending = tpl({ id: "te", language: "te", approvalStatus: "PENDING", enabled: true });
    const enApproved = tpl({ id: "en", language: "en", approvalStatus: "APPROVED", enabled: true });
    const enDisabled = tpl({ id: "en_off", language: "en", approvalStatus: "APPROVED", enabled: false });
    const teDraft = tpl({ id: "te_draft", language: "te", approvalStatus: "NOT_SUBMITTED", enabled: true });

    expect(selectApprovedTemplate([[tePending], [enApproved]])?.id).toBe("en");
    expect(selectApprovedTemplate([[tePending], [enDisabled]])).toBeNull();
    expect(selectApprovedTemplate([[teDraft]])).toBeNull();
  });

  it("ships repair_progress_update templates in en/te/hi, includes approval_url on estimate_sent, and removes customer portal wording", () => {
    const progressTpl = DEFAULT_TEMPLATES.find((t) => t.event === "repair_progress_update");
    expect(progressTpl).toBeDefined();
    expect(Object.keys(progressTpl!.body).sort()).toEqual(["en", "hi", "te"]);

    const estimateTpl = DEFAULT_TEMPLATES.find((t) => t.event === "estimate_sent");
    expect(estimateTpl).toBeDefined();
    expect(estimateTpl!.variables).toContain("repair_id");
    expect(estimateTpl!.variables).toContain("approval_url");
    expect(Object.keys(estimateTpl!.body).sort()).toEqual(["en", "hi", "te"]);

    for (const t of DEFAULT_TEMPLATES) {
      for (const body of Object.values(t.body)) {
        expect(body.toLowerCase()).not.toContain("customer portal");
      }
    }
  });
});

describe("Phase 2 external media storage & cron authentication", () => {
  it("reports media storage cleanly disabled when unconfigured and detects supported external providers", () => {
    expect(getMediaStorageStatus({})).toMatchObject({ configured: false, provider: "none" });
    expect(
      getMediaStorageStatus({
        MEDIA_STORAGE_PROVIDER: "cloudinary",
        CLOUDINARY_CLOUD_NAME: "demo",
      }),
    ).toMatchObject({
      configured: false,
      provider: "cloudinary",
      missing: ["CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"],
    });
    expect(
      getMediaStorageStatus({
        MEDIA_STORAGE_PROVIDER: "cloudinary",
        CLOUDINARY_CLOUD_NAME: "demo",
        CLOUDINARY_API_KEY: "key",
        CLOUDINARY_API_SECRET: "secret",
      }),
    ).toMatchObject({ configured: true, provider: "cloudinary", missing: [] });
    expect(getMediaStorageStatus({ BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_test" })).toMatchObject({
      configured: true,
      provider: "vercel_blob",
      missing: [],
    });
    expect(
      getMediaStorageStatus({
        R2_ACCOUNT_ID: "acc",
        R2_ACCESS_KEY_ID: "id",
        R2_SECRET_ACCESS_KEY: "sec",
        R2_BUCKET: "bucket",
        R2_PUBLIC_BASE_URL: "https://media.example.com",
      }),
    ).toMatchObject({ configured: true, provider: "r2", missing: [] });
  });

  it("enforces CRON_SECRET bearer auth with timing-safe comparison", () => {
    const reqOk = new Request("https://example.com/api/cron/sweep-notifications", {
      headers: { Authorization: "Bearer super-secret-cron-token" },
    });
    const reqBad = new Request("https://example.com/api/cron/sweep-notifications", {
      headers: { Authorization: "Bearer wrong-token" },
    });
    const reqMissing = new Request("https://example.com/api/cron/sweep-notifications");

    expect(() => verifyCronAuth(reqOk, {})).toThrow(/CRON_SECRET/);
    expect(() => verifyCronAuth(reqMissing, { CRON_SECRET: "super-secret-cron-token" })).toThrow(/Missing/);
    expect(() => verifyCronAuth(reqBad, { CRON_SECRET: "super-secret-cron-token" })).toThrow(/Invalid/);
    expect(() => verifyCronAuth(reqOk, { CRON_SECRET: "super-secret-cron-token" })).not.toThrow();
  });
});

describe("Phase 2 shop number & financial bug fixes", () => {
  it("never exposes Shop No. 10 or 11 publicly and hides unconfirmed shop numbers", () => {
    expect(BUSINESS_DEFAULTS.streetAddress).not.toMatch(/shop\s*no\.?\s*(10|11)/i);
    expect(BUSINESS_DEFAULTS.fullAddress).not.toMatch(/shop\s*no\.?\s*(10|11)/i);

    const hidden = resolveBusinessInfo({
      configured: true,
      businessName: "Rajesh Laptop Repairs",
      shopNumber: "Shop No. 12",
      shopNumberConfirmed: false,
      address: "Ground Floor, Sai Shikara Plaza, Karimnagar",
    } as never);
    expect(hidden.shopNumber).toBeNull();
    expect(hidden.shopNumberConfirmed).toBe(false);
    expect(hidden.streetAddress).not.toContain("Shop No. 12");

    const confirmed = resolveBusinessInfo({
      configured: true,
      businessName: "Rajesh Laptop Repairs",
      shopNumber: "Shop No. 12",
      shopNumberConfirmed: true,
      streetAddress: "Ground Floor, Sai Shikara Plaza",
      address: "Shop No. 12, Ground Floor, Sai Shikara Plaza, Karimnagar",
    } as never);
    expect(confirmed.shopNumber).toBe("Shop No. 12");
    expect(confirmed.shopNumberConfirmed).toBe(true);
    expect(confirmed.streetAddress).toContain("Shop No. 12");
  });

  it("allows PAID -> PAYMENT_PENDING on full refund and nets payments, reversals, and refunds", () => {
    expect(SERVICE_TRANSITIONS.PAID).toContain("PAYMENT_PENDING");
    expect(
      netPaid([
        { type: "PAYMENT", amountPaise: 50000, status: "COMPLETED" },
        { type: "REVERSAL", amountPaise: 25000, status: "COMPLETED" },
        { type: "REFUND", amountPaise: 10000, status: "COMPLETED" },
      ]),
    ).toBe(15000);
  });
});
