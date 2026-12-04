import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  COLLECTIONS,
  DEALER_PERMISSIONS,
  DEFAULT_DEALER_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  INVITATION_ROLES,
  INVITATION_STATUSES,
} from "@lsc/constants";
import {
  COMMANDS,
  DEFAULT_INVITE_TTL_HOURS,
  trackingUrlFor,
  buildInviteUrl,
  computeEffectiveInvitationStatus,
  hasDealerPermission,
  randomToken,
  sanitizeDealerPermissions,
  sha256,
  verifySubscription,
} from "@lsc/server";
import {
  acceptInvitationSchema,
  createDealerInvitationSchema,
  createStaffInvitationSchema,
  getInvitationByTokenSchema,
  listInvitationsSchema,
  regenerateInvitationSchema,
  revokeInvitationRecordSchema,
} from "@lsc/validation";
import { describe, expect, it } from "vitest";
import { adminRouteAccess } from "../../src/config/navigation";

describe("Phase 3: Invitation token security, status derivation, and validation", () => {
  it("generates 32-byte URL-safe tokens whose SHA-256 hash never reveals the plaintext token", () => {
    const t1 = randomToken(32);
    const t2 = randomToken(32);
    expect(t1).not.toBe(t2);
    expect(t1).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const h1 = sha256(t1);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).not.toContain(t1);
    expect(getInvitationByTokenSchema.safeParse({ token: t1 }).success).toBe(true);
    expect(getInvitationByTokenSchema.safeParse({ token: "too-short" }).success).toBe(false);
  });

  it("builds safe invitation URLs with configured origin or relative fallback", () => {
    const raw = randomToken(32);
    expect(buildInviteUrl(raw, "https://rajeshlaptoprepairs.in/")).toBe(`https://rajeshlaptoprepairs.in/invite/${raw}`);
    expect(buildInviteUrl(raw, "")).toBe(`/invite/${raw}`);
    expect(buildInviteUrl(raw, "javascript:alert(1)")).toBe(`/invite/${raw}`);
    expect(DEFAULT_INVITE_TTL_HOURS).toBe(72);
  });

  it("derives pending, accepted, expired, and revoked statuses accurately", () => {
    const now = 1_750_000_000_000;
    expect(INVITATION_STATUSES).toEqual(["pending", "accepted", "expired", "revoked"]);
    expect(INVITATION_ROLES).toEqual(["staff", "dealer"]);

    expect(computeEffectiveInvitationStatus({ status: "pending", used: false, expiresAt: now + 3600_000 }, now)).toBe("pending");
    expect(computeEffectiveInvitationStatus({ status: "pending", used: false, expiresAt: now - 1000 }, now)).toBe("expired");
    expect(computeEffectiveInvitationStatus({ status: "pending", used: false, expiresAt: now }, now)).toBe("expired");
    expect(computeEffectiveInvitationStatus({ status: "revoked", used: false, expiresAt: now + 3600_000 }, now)).toBe("revoked");
    expect(computeEffectiveInvitationStatus({ status: "pending", revokedAt: now - 100, expiresAt: now + 3600_000 }, now)).toBe("revoked");
    expect(computeEffectiveInvitationStatus({ status: "accepted", used: true, expiresAt: now - 1000 }, now)).toBe("accepted");
    expect(computeEffectiveInvitationStatus({ used: true, expiresAt: now + 3600_000 }, now)).toBe("accepted");
  });

  it("enforces strict schemas to block role escalation and permission tampering on acceptance", () => {
    const token = randomToken(32);
    expect(acceptInvitationSchema.safeParse({ token }).success).toBe(true);
    expect(acceptInvitationSchema.safeParse({ token, displayName: "Ravi Kumar" }).success).toBe(true);
    // Strict schema rejects any client-injected privilege fields
    expect(acceptInvitationSchema.safeParse({ token, role: "admin" }).success).toBe(false);
    expect(acceptInvitationSchema.safeParse({ token, permissions: ["users.manage"] }).success).toBe(false);
    expect(acceptInvitationSchema.safeParse({ token, dealerId: "D1" }).success).toBe(false);
    expect(acceptInvitationSchema.safeParse({ token, status: "active" }).success).toBe(false);
  });

  it("validates Staff and Dealer invitation creation payloads with sensible 72h defaults", () => {
    const staffOk = createStaffInvitationSchema.safeParse({
      displayName: "Srinivas Rao",
      email: "SRINIVAS@Example.COM ",
      designation: "technician",
      permissions: [...DEFAULT_STAFF_PERMISSIONS],
    });
    expect(staffOk.success).toBe(true);
    if (staffOk.success) {
      expect(staffOk.data.email).toBe("srinivas@example.com");
      expect(staffOk.data.expiresInHours).toBe(72);
    }

    // Rejects staff invite without permissions or with injected role
    expect(
      createStaffInvitationSchema.safeParse({
        displayName: "No Perms",
        email: "noperms@example.com",
        permissions: [],
      }).success,
    ).toBe(false);
    expect(
      createStaffInvitationSchema.safeParse({
        displayName: "Injected",
        email: "injected@example.com",
        permissions: [...DEFAULT_STAFF_PERMISSIONS],
        role: "admin",
      }).success,
    ).toBe(false);

    const dealerOk = createDealerInvitationSchema.safeParse({
      ownerName: "Suresh Reddy",
      businessName: "Sri Sai Computers",
      email: "Dealer@Example.COM",
    });
    expect(dealerOk.success).toBe(true);
    if (dealerOk.success) {
      expect(dealerOk.data.email).toBe("dealer@example.com");
      expect(dealerOk.data.phone).toBeUndefined(); // optional phone supported
      expect(dealerOk.data.expiresInHours).toBe(72);
      expect(dealerOk.data.dealerPermissions).toEqual([...DEFAULT_DEALER_PERMISSIONS]);
    }

    expect(sanitizeDealerPermissions(["dealer.orders.create", "invalid.perm", "dealer.orders.create"])).toEqual([
      "dealer.orders.create",
    ]);
    expect(sanitizeDealerPermissions([])).toEqual([...DEFAULT_DEALER_PERMISSIONS]);
    expect(DEALER_PERMISSIONS.length).toBeGreaterThanOrEqual(5);

    expect(revokeInvitationRecordSchema.safeParse({ invitationId: "abc123", reason: "Wrong email" }).success).toBe(true);
    expect(regenerateInvitationSchema.safeParse({ invitationId: "abc123" }).success).toBe(true);
    expect(listInvitationsSchema.safeParse({ role: "dealer", status: "pending" }).success).toBe(true);
  });
});

describe("Phase 3: Server command authorization & Admin route guards", () => {
  it("restricts all invitation management commands strictly to admin role", () => {
    const adminCommands = [
      "createStaffInvitation",
      "createDealerInvitation",
      "listInvitations",
      "revokeInvitation",
      "regenerateInvitation",
    ] as const;

    for (const cmd of adminCommands) {
      expect(COMMANDS[cmd]?.access).toEqual({ kind: "user", roles: ["admin"] });
    }
    expect(COMMANDS.getInvitationByToken?.access).toEqual({ kind: "public" });
    expect(COMMANDS.acceptInvitation?.access).toEqual({ kind: "token" });
  });

  it("marks /admin/invitations as adminOnly in route access control", () => {
    expect(adminRouteAccess("/admin/invitations")).toEqual({ adminOnly: true });
    expect(adminRouteAccess("/admin/invitations/sub")).toEqual({ adminOnly: true });
  });
});

describe("Phase 3: Complete Firestore security rules static coverage audit", () => {
  const rulesPath = resolve(__dirname, "../../../../firebase/firestore.rules");
  const rules = readFileSync(rulesPath, "utf8");

  it("uses rules_version 2, validates live /users/{uid} docs, and denies all unmatched paths", () => {
    expect(rules).toContain("rules_version = '2';");
    expect(rules).toContain("/databases/$(database)/documents/users/$(u)");
    expect(rules).toContain("u.get('status', '') == 'active'");
    expect(rules).toContain("u.get('deletedAt', null) == null");
    expect(rules).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
    // Never allow unrestricted read/write
    expect(rules).not.toMatch(/allow\s+read\s*,\s*write\s*:\s*if\s+true/);
    expect(rules).not.toMatch(/allow\s+write\s*:\s*if\s+true/);
    expect(rules).not.toMatch(/allow\s+create\s*:\s*if\s+true/);
  });

  it("explicitly covers every top-level collection in COLLECTIONS plus system and contactRequests", () => {
    const subcollectionKeys = new Set(["serviceTimeline", "serviceInternal"]);
    const topLevelCollections = Object.entries(COLLECTIONS)
      .filter(([key]) => !subcollectionKeys.has(key))
      .map(([, name]) => name);

    const extraTopLevel = ["system", "contactRequests"];
    for (const col of [...topLevelCollections, ...extraTopLevel]) {
      const pattern = new RegExp(`match\\s+/${col}/\\{[^}]+\\}`);
      expect(rules, `Missing explicit rule for top-level collection /${col}`).toMatch(pattern);
    }
  });

  it("explicitly covers every nested subcollection in the codebase", () => {
    const expectedSubcollections = [
      "match /events/{eventId}",
      "match /internalNotes/{noteId}",
      "match /timeline/{eventId}",
      "match /tests/{testId}",
      "match /partRequests/{requestId}",
      "match /notes/{noteId}",
    ];
    for (const sub of expectedSubcollections) {
      expect(rules, `Missing explicit subcollection rule: ${sub}`).toContain(sub);
    }
  });

  it("explicitly locks server-only collections and keeps auditLogs immutable", () => {
    for (const locked of [
      "invitations",
      "estimateApprovalTokens",
      "system",
      "idCounters",
      "idempotencyKeys",
      "rateLimits",
    ]) {
      const re = new RegExp(`match\\s+/${locked}/\\{[^}]+\\}\\s*\\{\\s*allow read, write: if false;\\s*\\}`);
      expect(rules, `Server-only collection /${locked} must deny all reads and writes`).toMatch(re);
    }
    expect(rules).toMatch(
      /match\s+\/auditLogs\/\{id\}\s*\{\s*allow read: if staffCan\('audit\.view'\);\s*allow create, update, delete: if false;\s*\}/,
    );
  });

  it("aligns server dealer permission evaluation, URL origin checks, and webhook verification", () => {
    // Explicit empty dealerPermissions array denies access (matching Firestore rules dealerCan)
    expect(hasDealerPermission({ dealerPermissions: [] }, "dealer.invoices.view")).toBe(false);
    expect(hasDealerPermission({ dealerPermissions: ["dealer.submissions.create"] }, "dealer.invoices.view")).toBe(false);
    expect(hasDealerPermission({ dealerPermissions: ["dealer.invoices.view"] }, "dealer.invoices.view")).toBe(true);
    // Legacy dealer doc without dealerPermissions field inherits defaults
    expect(hasDealerPermission({}, "dealer.invoices.view")).toBe(true);
    expect(hasDealerPermission(null, "dealer.invoices.view")).toBe(false);

    // Customer links only ever use an http(s) origin; a misconfigured scheme falls back to the default site.
    const tok = randomToken(32);
    const prev = process.env.PUBLIC_SITE_URL;
    process.env.PUBLIC_SITE_URL = "https://rajeshlaptoprepairs.in/";
    expect(trackingUrlFor("RLR-7K4M-9P2X", tok)).toBe(`https://rajeshlaptoprepairs.in/track?id=RLR-7K4M-9P2X&approvalToken=${tok}`);
    process.env.PUBLIC_SITE_URL = "javascript:alert(1)";
    expect(trackingUrlFor("RLR-7K4M-9P2X")).toMatch(/^https:\/\/rajeshlaptoprepairs\.co\.in\/track\?/);
    if (prev === undefined) delete process.env.PUBLIC_SITE_URL;
    else process.env.PUBLIC_SITE_URL = prev;

    // WhatsApp subscription verify token uses constant-time verification
    expect(verifySubscription({ "hub.mode": "subscribe", "hub.verify_token": "secret123", "hub.challenge": "ok" }, "secret123")).toBe("ok");
    expect(verifySubscription({ "hub.mode": "subscribe", "hub.verify_token": "secret12", "hub.challenge": "ok" }, "secret123")).toBeNull();
    expect(verifySubscription({ "hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "ok" }, "secret123")).toBeNull();
  });
});
