// @vitest-environment node
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@lsc/server";
import type * as ServerModule from "@lsc/server";

const mockState = vi.hoisted(() => ({
  cookieValue: undefined as string | undefined,
  verifyIdTokenStrict: vi.fn(),
  verifyIdToken: vi.fn(),
  verifySessionCookie: vi.fn(),
  loadCaller: vi.fn(),
  isActiveDealerWithPermission: vi.fn(),
  getAuthorizedInvoicePdf: vi.fn(),
  getSession: vi.fn(),
  uploadToConfiguredProvider: vi.fn(),
  getMediaStorageStatus: vi.fn(),
  markWebhookVerified: vi.fn(),
  processWhatsAppWebhook: vi.fn(),
  sweepNotificationJobs: vi.fn(),
  cleanupExpiredRateLimits: vi.fn(),
  enqueueApprovalReminders: vi.fn(),
  rebuildDashboardAggregates: vi.fn(),
  syncGoogleReviews: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => (mockState.cookieValue && name === "lsc_session" ? { value: mockState.cookieValue } : undefined),
  })),
}));

vi.mock("@/lib/session/server", () => ({
  getSession: (...args: unknown[]) => mockState.getSession(...args),
}));

vi.mock("@/lib/storage/provider", () => ({
  getMediaStorageStatus: (...args: unknown[]) => mockState.getMediaStorageStatus(...args),
  uploadToConfiguredProvider: (...args: unknown[]) => mockState.uploadToConfiguredProvider(...args),
}));

vi.mock("@lsc/server", async (importOriginal) => {
  const actual = await importOriginal<typeof ServerModule>();
  return {
    ...actual,
    adminAuth: () => ({
      verifyIdToken: (...args: unknown[]) => mockState.verifyIdToken(...args),
      verifySessionCookie: (...args: unknown[]) => mockState.verifySessionCookie(...args),
    }),
    verifyIdTokenStrict: (...args: unknown[]) => mockState.verifyIdTokenStrict(...args),
    loadCaller: (...args: unknown[]) => mockState.loadCaller(...args),
    isActiveDealerWithPermission: (...args: unknown[]) => mockState.isActiveDealerWithPermission(...args),
    getAuthorizedInvoicePdf: (...args: unknown[]) => mockState.getAuthorizedInvoicePdf(...args),
    markWebhookVerified: (...args: unknown[]) => mockState.markWebhookVerified(...args),
    processWhatsAppWebhook: (...args: unknown[]) => mockState.processWhatsAppWebhook(...args),
    sweepNotificationJobs: (...args: unknown[]) => mockState.sweepNotificationJobs(...args),
    cleanupExpiredRateLimits: (...args: unknown[]) => mockState.cleanupExpiredRateLimits(...args),
    enqueueApprovalReminders: (...args: unknown[]) => mockState.enqueueApprovalReminders(...args),
    rebuildDashboardAggregates: (...args: unknown[]) => mockState.rebuildDashboardAggregates(...args),
    syncGoogleReviews: (...args: unknown[]) => mockState.syncGoogleReviews(...args),
  };
});

import { AppError } from "@lsc/server";
import { GET as getInvoiceRoute } from "@/app/api/invoices/[invoiceId]/route";
import { POST as postUploadRoute } from "@/app/api/uploads/route";
import { GET as getWebhookRoute, POST as postWebhookRoute } from "@/app/api/whatsapp/webhook/route";
import { GET as cronSweep } from "@/app/api/cron/sweep-notifications/route";
import { GET as cronReminders } from "@/app/api/cron/approval-reminders/route";
import { GET as cronAggregates } from "@/app/api/cron/rebuild-aggregates/route";
import { GET as cronReviews } from "@/app/api/cron/sync-reviews/route";
import { GET as cronAttendance } from "@/app/api/cron/attendance-auto-close/route";

function makeCaller(overrides: Partial<Caller> = {}): Caller {
  return {
    uid: "u1",
    role: "staff",
    status: "active",
    permissions: ["dashboard.view"],
    dealerPermissions: [],
    displayName: "Test User",
    email: "test@example.com",
    phone: null,
    customerId: null,
    dealerId: null,
    preferredLocale: "en",
    ...overrides,
  };
}

function makeUploadRequest(opts: {
  folder: string;
  token?: string;
  mime?: string;
  kind?: "image" | "audio" | "video";
}): Request {
  const form = new FormData();
  const mime = opts.mime ?? "image/jpeg";
  // Real JPEG magic bytes for image uploads: the route checks the file's content, not just its label.
  const body = mime.startsWith("image/") ? new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]) : new TextEncoder().encode("alert(1)");
  const file = new File([body], "photo.jpg", { type: mime });
  form.set("file", file);
  form.set("folder", opts.folder);
  form.set("kind", opts.kind ?? "image");
  return new Request("https://example.test/api/uploads", {
    method: "POST",
    headers: opts.token ? { Authorization: `Bearer ${opts.token}` } : {},
    body: form,
  });
}

describe("HTTP Route Security: Invoice PDF endpoint (/api/invoices/[invoiceId])", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.cookieValue = undefined;
  });

  it("rejects unauthenticated requests with 401", async () => {
    const req = new Request("https://example.test/api/invoices/INV1");
    const res = await getInvoiceRoute(req, { params: Promise.resolve({ invoiceId: "INV1" }) });
    expect(res.status).toBe(401);
    expect(mockState.getAuthorizedInvoicePdf).not.toHaveBeenCalled();
  });

  it("rejects suspended/inactive accounts with 401 before calling PDF authorization", async () => {
    mockState.verifyIdToken.mockResolvedValue({ uid: "u-susp" });
    mockState.loadCaller.mockResolvedValue(makeCaller({ uid: "u-susp", status: "suspended" }));

    const req = new Request("https://example.test/api/invoices/INV1", {
      headers: { Authorization: "Bearer valid-token" },
    });
    const res = await getInvoiceRoute(req, { params: Promise.resolve({ invoiceId: "INV1" }) });
    expect(res.status).toBe(401);
    expect(mockState.getAuthorizedInvoicePdf).not.toHaveBeenCalled();
  });

  it("returns 404 when getAuthorizedInvoicePdf denies an unauthorized staff or cross-dealer caller", async () => {
    mockState.verifyIdToken.mockResolvedValue({ uid: "dealerB" });
    mockState.loadCaller.mockResolvedValue(makeCaller({ uid: "dealerB", role: "dealer", dealerId: "D2" }));
    mockState.getAuthorizedInvoicePdf.mockRejectedValue(new AppError("NOT_FOUND", "Invoice not found."));

    const req = new Request("https://example.test/api/invoices/INV1", {
      headers: { Authorization: "Bearer dealer-b-token" },
    });
    const res = await getInvoiceRoute(req, { params: Promise.resolve({ invoiceId: "INV1" }) });
    expect(res.status).toBe(404);
    expect(mockState.getAuthorizedInvoicePdf).toHaveBeenCalledWith("INV1", expect.objectContaining({ dealerId: "D2" }));
  });
});

describe("HTTP Route Security: Media upload endpoint (/api/uploads)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.cookieValue = undefined;
    mockState.getMediaStorageStatus.mockReturnValue({
      configured: true,
      provider: "r2",
      missing: [],
      message: "Configured",
    });
    mockState.uploadToConfiguredProvider.mockResolvedValue({
      url: "https://media.example.test/ok.jpg",
      key: "ok.jpg",
      provider: "r2",
    });
  });

  it("rejects unauthenticated uploads with 401", async () => {
    mockState.getSession.mockResolvedValue({ kind: "anonymous" });
    const res = await postUploadRoute(makeUploadRequest({ folder: "gallery/hero" }));
    expect(res.status).toBe(401);
    expect(mockState.uploadToConfiguredProvider).not.toHaveBeenCalled();
  });

  it("rejects path traversal and unknown folders", async () => {
    mockState.verifyIdTokenStrict.mockResolvedValue({ uid: "admin1" });
    mockState.loadCaller.mockResolvedValue(makeCaller({ uid: "admin1", role: "admin" }));

    const traversal = await postUploadRoute(makeUploadRequest({ folder: "dealers/D1/../../gallery", token: "tok" }));
    expect(traversal.status).toBe(422);

    const unknownFolder = await postUploadRoute(makeUploadRequest({ folder: "private/secrets", token: "tok" }));
    expect(unknownFolder.status).toBe(403);
    expect(mockState.uploadToConfiguredProvider).not.toHaveBeenCalled();
  });

  it("blocks Dealer A from uploading to Dealer B's folder, non-submission folders, or without dealer.submissions.create", async () => {
    mockState.verifyIdTokenStrict.mockResolvedValue({ uid: "dealerU1" });
    mockState.loadCaller.mockResolvedValue(makeCaller({ uid: "dealerU1", role: "dealer", dealerId: "D1" }));
    mockState.isActiveDealerWithPermission.mockResolvedValue(true);

    // Cross-dealer folder attempt
    const crossDealer = await postUploadRoute(
      makeUploadRequest({ folder: "dealers/D2/submissions/req-1", token: "tok" }),
    );
    expect(crossDealer.status).toBe(403);

    // Non-submissions subfolder attempt
    const wrongSub = await postUploadRoute(makeUploadRequest({ folder: "dealers/D1/profile/avatar", token: "tok" }));
    expect(wrongSub.status).toBe(403);

    // Missing dealer.submissions.create or suspended dealer profile
    mockState.isActiveDealerWithPermission.mockResolvedValue(false);
    const noPerm = await postUploadRoute(makeUploadRequest({ folder: "dealers/D1/submissions/req-1", token: "tok" }));
    expect(noPerm.status).toBe(403);
    expect(mockState.uploadToConfiguredProvider).not.toHaveBeenCalled();

    // Authorized active dealer with dealer.submissions.create succeeds for own submission folder
    mockState.isActiveDealerWithPermission.mockResolvedValue(true);
    const okRes = await postUploadRoute(makeUploadRequest({ folder: "dealers/D1/submissions/req-1", token: "tok" }));
    expect(okRes.status).toBe(201);
  });

  it("blocks restricted staff from gallery, refurbished, and customer folders and blocks disallowed MIME types", async () => {
    mockState.verifyIdTokenStrict.mockResolvedValue({ uid: "tech1" });
    mockState.loadCaller.mockResolvedValue(
      makeCaller({ uid: "tech1", role: "staff", permissions: ["dashboard.view", "services.view"] }),
    );

    expect((await postUploadRoute(makeUploadRequest({ folder: "gallery/shop", token: "tok" }))).status).toBe(403);
    expect((await postUploadRoute(makeUploadRequest({ folder: "refurbished/item1", token: "tok" }))).status).toBe(403);
    expect((await postUploadRoute(makeUploadRequest({ folder: "customers/C1/intake", token: "tok" }))).status).toBe(403);

    // Even admin cannot upload executable/JS MIME type
    mockState.loadCaller.mockResolvedValue(makeCaller({ uid: "admin1", role: "admin" }));
    const badMime = await postUploadRoute(
      makeUploadRequest({ folder: "gallery/shop", token: "tok", mime: "application/javascript" }),
    );
    expect(badMime.status).toBe(422);
    expect(mockState.uploadToConfiguredProvider).not.toHaveBeenCalled();
  });
});

describe("HTTP Route Security: attendance selfie uploads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.cookieValue = undefined;
    mockState.getMediaStorageStatus.mockReturnValue({ configured: true, provider: "r2", missing: [], message: "Configured" });
    mockState.uploadToConfiguredProvider.mockResolvedValue({ url: "https://media.example.test/a.jpg", key: "a.jpg", provider: "r2" });
  });

  it("lets staff upload only their own attendance photo for a valid date", async () => {
    mockState.verifyIdTokenStrict.mockResolvedValue({ uid: "tech1" });
    mockState.loadCaller.mockResolvedValue(makeCaller({ uid: "tech1", role: "staff", permissions: ["dashboard.view"] }));
    expect((await postUploadRoute(makeUploadRequest({ folder: "attendance/tech1/2026-12-05", token: "tok" }))).status).toBe(201);
    expect((await postUploadRoute(makeUploadRequest({ folder: "attendance/tech2/2026-12-05", token: "tok" }))).status).toBe(403);
    expect((await postUploadRoute(makeUploadRequest({ folder: "attendance/tech1/today", token: "tok" }))).status).toBe(403);
    expect((await postUploadRoute(makeUploadRequest({ folder: "attendance/tech1/2026-12-05/extra", token: "tok" }))).status).toBe(403);
  });

  it("never lets a dealer upload attendance photos", async () => {
    mockState.verifyIdTokenStrict.mockResolvedValue({ uid: "d1" });
    mockState.loadCaller.mockResolvedValue(makeCaller({ uid: "d1", role: "dealer", dealerId: "D1" }));
    expect((await postUploadRoute(makeUploadRequest({ folder: "attendance/d1/2026-12-05", token: "tok" }))).status).toBe(403);
  });
});

describe("HTTP Route Security: All Cron endpoints reject missing or invalid CRON_SECRET", () => {
  const savedSecret = process.env.CRON_SECRET;

  afterEach(() => {
    if (savedSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = savedSecret;
  });

  const cronHandlers = [
    ["sweep-notifications", cronSweep],
    ["approval-reminders", cronReminders],
    ["rebuild-aggregates", cronAggregates],
    ["sync-reviews", cronReviews],
    ["attendance-auto-close", cronAttendance],
  ] as const;

  it.each(cronHandlers)("/api/cron/%s fails closed when CRON_SECRET is missing, omitted, or wrong", async (name, handler) => {
    delete process.env.CRON_SECRET;
    const unconfigured = await handler(
      new Request(`https://example.test/api/cron/${name}`, {
        headers: { Authorization: "Bearer anything" },
      }),
    );
    expect(unconfigured.status).toBe(503);

    process.env.CRON_SECRET = "expected-cron-secret-value";

    const missingHeader = await handler(new Request(`https://example.test/api/cron/${name}`));
    expect(missingHeader.status).toBe(401);

    const wrongScheme = await handler(
      new Request(`https://example.test/api/cron/${name}`, {
        headers: { Authorization: "Basic expected-cron-secret-value" },
      }),
    );
    expect(wrongScheme.status).toBe(401);

    const wrongToken = await handler(
      new Request(`https://example.test/api/cron/${name}`, {
        headers: { Authorization: "Bearer invalid-cron-secret" },
      }),
    );
    expect(wrongToken.status).toBe(403);
  });
});

describe("HTTP Route Security: WhatsApp webhook (/api/whatsapp/webhook) handshake & HMAC signatures", () => {
  const savedVerify = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  const savedSecret = process.env.WHATSAPP_APP_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = "test-verify-token-xyz";
    process.env.WHATSAPP_APP_SECRET = "test-app-secret-123";
    mockState.markWebhookVerified.mockResolvedValue(undefined);
    mockState.processWhatsAppWebhook.mockResolvedValue({ messages: 0, statuses: 0, duplicates: 0 });
  });

  afterEach(() => {
    if (savedVerify === undefined) delete process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
    else process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = savedVerify;
    if (savedSecret === undefined) delete process.env.WHATSAPP_APP_SECRET;
    else process.env.WHATSAPP_APP_SECRET = savedSecret;
  });

  it("rejects GET handshake with wrong verify token or mode, accepts valid token", async () => {
    const badTok = await getWebhookRoute(
      new Request("https://example.test/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=ch1"),
    );
    expect(badTok.status).toBe(403);

    const badMode = await getWebhookRoute(
      new Request(
        "https://example.test/api/whatsapp/webhook?hub.mode=unsubscribe&hub.verify_token=test-verify-token-xyz&hub.challenge=ch1",
      ),
    );
    expect(badMode.status).toBe(403);

    const okRes = await getWebhookRoute(
      new Request(
        "https://example.test/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=test-verify-token-xyz&hub.challenge=challenge-42",
      ),
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.text()).toBe("challenge-42");
  });

  it("rejects POST events with missing, malformed, forged, tampered, or unconfigured HMAC-SHA256 signatures", async () => {
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
    const validSig = `sha256=${createHmac("sha256", "test-app-secret-123").update(body).digest("hex")}`;

    // Missing header
    expect(
      (
        await postWebhookRoute(
          new Request("https://example.test/api/whatsapp/webhook", { method: "POST", body }),
        )
      ).status,
    ).toBe(401);

    // Forged signature
    expect(
      (
        await postWebhookRoute(
          new Request("https://example.test/api/whatsapp/webhook", {
            method: "POST",
            headers: { "x-hub-signature-256": `sha256=${"a".repeat(64)}` },
            body,
          }),
        )
      ).status,
    ).toBe(401);

    // Tampered body with valid signature for original body
    expect(
      (
        await postWebhookRoute(
          new Request("https://example.test/api/whatsapp/webhook", {
            method: "POST",
            headers: { "x-hub-signature-256": validSig },
            body: JSON.stringify({ object: "whatsapp_business_account", entry: [{ tampered: true }] }),
          }),
        )
      ).status,
    ).toBe(401);

    // Unconfigured WHATSAPP_APP_SECRET fails closed with 401
    delete process.env.WHATSAPP_APP_SECRET;
    expect(
      (
        await postWebhookRoute(
          new Request("https://example.test/api/whatsapp/webhook", {
            method: "POST",
            headers: { "x-hub-signature-256": validSig },
            body,
          }),
        )
      ).status,
    ).toBe(401);

    expect(mockState.processWhatsAppWebhook).not.toHaveBeenCalled();

    // Valid signature passes
    process.env.WHATSAPP_APP_SECRET = "test-app-secret-123";
    const okRes = await postWebhookRoute(
      new Request("https://example.test/api/whatsapp/webhook", {
        method: "POST",
        headers: { "x-hub-signature-256": validSig },
        body,
      }),
    );
    expect(okRes.status).toBe(200);
    expect(mockState.processWhatsAppWebhook).toHaveBeenCalledTimes(1);
  });
});
