import { COLLECTIONS } from "@lsc/constants";
import { Timestamp } from "firebase-admin/firestore";
import { beforeAll, describe, expect, it } from "vitest";
import {
  adminAuth,
  bootstrapFirstAdmin,
  db,
  getAuthorizedInvoicePdf,
  loadCaller,
  sha256,
} from "../src/index";
import {
  call,
  expectError,
  installFakeWhatsApp,
  nextWorkingDay,
  resetEmulators,
  rid,
  signInWithPassword,
} from "./helpers";

const ADMIN = {
  email: "sec-admin@rajeshlaptops.test",
  password: "SecAdmin-pass-2026!",
  displayName: "Security Admin",
};

let adminToken: string;

beforeAll(async () => {
  await resetEmulators();
  installFakeWhatsApp();
  await bootstrapFirstAdmin(ADMIN);
  adminToken = await signInWithPassword(ADMIN.email, ADMIN.password);
  await call(adminToken, "updateBusinessSettings", {
    profile: {
      businessName: "Rajesh Laptop Repairs",
      phone: "9000000001",
      email: "info@rajeshlaptops.test",
      address: "Main Road, Karimnagar",
      city: "Karimnagar",
      state: "Telangana",
      pincode: "505001",
      defaultLocale: "en",
      timezone: "Asia/Kolkata",
      currency: "INR",
    },
  });
});

describe("Phase 3 E2E: Staff invitation acceptance, verification, replay, and password safety", () => {
  const staffEmail = "invited-tech@rajeshlaptops.test";
  const staffOriginalPassword = "Existing-Tech-Pass-2026!";
  let staffUid: string;
  let staffToken: string;

  it("enforces verified matching email, rejects legacy bypass, prevents replay, and preserves existing Auth password", async () => {
    // Pre-existing Firebase Auth account (unverified initially)
    const createdAuth = await adminAuth().createUser({
      email: staffEmail,
      password: staffOriginalPassword,
      displayName: "Original Tech Name",
      emailVerified: false,
    });
    staffUid = createdAuth.uid;

    // Also create a different verified user to test email-binding mismatch
    await adminAuth().createUser({
      email: "wrong-person@rajeshlaptops.test",
      password: "WrongPerson-pass-2026!",
      displayName: "Wrong Person",
      emailVerified: true,
    });

    // Admin generates a Phase 3 staff invitation with restricted permissions
    const invite = await call<{
      invitationId: string;
      invitePath: string;
      inviteUrl: string;
      role: string;
      email: string;
    }>(adminToken, "createStaffInvitation", {
      displayName: "Arjun Tech",
      email: staffEmail,
      phone: "9111100001",
      designation: "technician",
      permissions: ["dashboard.view", "services.view"],
    });

    const rawToken = invite.invitePath.split("/").pop()!;
    expect(invite.invitationId).toBe(sha256(rawToken));

    // Verify plaintext token is NEVER stored in Firestore
    const invDoc = await db().collection(COLLECTIONS.invitations).doc(invite.invitationId).get();
    expect(invDoc.exists).toBe(true);
    expect(JSON.stringify(invDoc.data())).not.toContain(rawToken);
    expect(invDoc.get("tokenHash")).toBe(sha256(rawToken));

    // Duplicate active staff invitation for the same email is rejected
    await expectError(
      call(adminToken, "createStaffInvitation", {
        displayName: "Arjun Duplicate",
        email: staffEmail,
        designation: "technician",
        permissions: ["dashboard.view"],
      }),
      "CONFLICT",
    );

    // Legacy password-set flow cannot bypass Phase 3 email verification
    await expectError(
      call(null, "completeInvitation", { token: rawToken, password: "Overwritten-pass-2026!" }),
      "BUSINESS_RULE",
      "EMAIL_VERIFICATION_REQUIRED",
    );

    // Unverified matching email is rejected
    const unverifiedToken = await signInWithPassword(staffEmail, staffOriginalPassword);
    await expectError(
      call(unverifiedToken, "acceptInvitation", { token: rawToken }),
      "BUSINESS_RULE",
      "EMAIL_NOT_VERIFIED",
    );

    // Verified WRONG email is rejected and logged
    const wrongToken = await signInWithPassword("wrong-person@rajeshlaptops.test", "WrongPerson-pass-2026!");
    await expectError(call(wrongToken, "acceptInvitation", { token: rawToken }), "FORBIDDEN");

    // Verify the invited user's email and attempt concurrent acceptance (replay race)
    await adminAuth().updateUser(staffUid, { emailVerified: true });
    const verifiedToken = await signInWithPassword(staffEmail, staffOriginalPassword);

    const [first, second] = await Promise.allSettled([
      call<{ uid: string; role: string }>(verifiedToken, "acceptInvitation", { token: rawToken }),
      call<{ uid: string; role: string }>(verifiedToken, "acceptInvitation", { token: rawToken }),
    ]);

    const fulfilled = [first, second].filter((r) => r.status === "fulfilled");
    const rejected = [first, second].filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    // Subsequent reuse is rejected with CONFLICT
    await expectError(call(verifiedToken, "acceptInvitation", { token: rawToken }), "CONFLICT");

    // Existing Auth password was NEVER overwritten (user can still sign in with original password)
    staffToken = await signInWithPassword(staffEmail, staffOriginalPassword);

    // Exact admin-approved role & permissions assigned
    const userDoc = (await db().collection(COLLECTIONS.users).doc(staffUid).get()).data()!;
    expect(userDoc.role).toBe("staff");
    expect(userDoc.status).toBe("active");
    expect(userDoc.permissions).toEqual(["dashboard.view", "services.view"]);
    expect((await db().collection(COLLECTIONS.staffProfiles).doc(staffUid).get()).get("status")).toBe("active");

    const acceptedInv = (await db().collection(COLLECTIONS.invitations).doc(invite.invitationId).get()).data()!;
    expect(acceptedInv.status).toBe("accepted");
    expect(acceptedInv.used).toBe(true);
    expect(acceptedInv.acceptedByUid).toBe(staffUid);
    expect(acceptedInv.acceptedByEmail).toBe(staffEmail);
  });

  it("enforces staff permission restrictions across admin, invitation, finance, and unassigned job commands", async () => {
    // Staff with only [dashboard.view, services.view] is blocked from all privileged commands
    await expectError(
      call(staffToken, "createStaffInvitation", {
        displayName: "Rogue",
        email: "rogue@rajeshlaptops.test",
        designation: "technician",
        permissions: ["dashboard.view"],
      }),
      "FORBIDDEN",
    );
    await expectError(call(staffToken, "listInvitations", {}), "FORBIDDEN");
    await expectError(
      call(staffToken, "createDealer", {
        businessName: "Rogue Dealer",
        ownerName: "Rogue",
        phone: "9111199999",
        email: "rogue-dealer@rajeshlaptops.test",
        address: "Main St",
        city: "Karimnagar",
        businessType: "retail_shop",
        discountBps: 0,
        createLogin: false,
      }),
      "FORBIDDEN",
    );
    await expectError(
      call(staffToken, "updateBusinessSettings", { tax: { gstRateBps: 0, pricesIncludeTax: false, taxLabel: "GST" } }),
      "FORBIDDEN",
    );
    await expectError(
      call(staffToken, "changeUserRole", { uid: staffUid, role: "admin", reason: "self-promote" }),
      "FORBIDDEN",
    );

    // Create a walk-in job unassigned to this staff member
    const jobRes = await call<{ serviceId: string }>(adminToken, "createWalkInService", {
      customer: { name: "WalkIn Cust", phone: "9222200001", preferredLocale: "en", whatsappConsent: false },
      laptop: { brand: "Lenovo", model: "ThinkPad E14" },
      problemCategory: "charging",
      problemDescription: "USB-C charging port does not detect adapter reliably.",
      intake: {
        deviceCondition: "good",
        screenCondition: "good",
        bodyCondition: "good",
        keyboardCondition: "good",
        powerCondition: "no_power",
        chargerReceived: true,
        customerReportedIssue: "Not charging",
        photos: [],
        customerAcknowledged: true,
      },
      clientRequestId: rid(),
    });

    // Staff without diagnosis.create / services.update / payments.create / invoices.create is denied
    await expectError(
      call(staffToken, "createDiagnosis", {
        serviceId: jobRes.serviceId,
        inspectionFindings: "Broken port",
        rootCause: "Port",
        recommendedRepair: "Replace port",
        estimatedLabourPaise: 50000,
        estimatedHours: 1,
      }),
      "FORBIDDEN",
    );
    await expectError(
      call(staffToken, "createPayment", {
        serviceId: jobRes.serviceId,
        amountPaise: 50000,
        method: "cash",
        clientRequestId: rid(),
      }),
      "FORBIDDEN",
    );
    await expectError(call(staffToken, "generateInvoice", { serviceId: jobRes.serviceId }), "FORBIDDEN");
    // Unassigned staff cannot even add an internal note to an unassigned job
    await expectError(
      call(staffToken, "addInternalNote", { serviceId: jobRes.serviceId, note: "Snooping" }),
      "FORBIDDEN",
    );
  });
});

describe("Phase 3 E2E: Expired, revoked, and regenerated invitation tokens", () => {
  it("rejects expired invitations, revoked invitations, and old tokens after regeneration", async () => {
    const expiredEmail = "expired-staff@rajeshlaptops.test";
    await adminAuth().createUser({ email: expiredEmail, password: "Expired-pass-2026!", emailVerified: true });
    const expiredUserToken = await signInWithPassword(expiredEmail, "Expired-pass-2026!");

    const inv1 = await call<{ invitationId: string; invitePath: string }>(adminToken, "createStaffInvitation", {
      displayName: "Expired Staff",
      email: expiredEmail,
      designation: "technician",
      permissions: ["dashboard.view", "services.view"],
    });
    const raw1 = inv1.invitePath.split("/").pop()!;

    // Force expiry in Firestore
    await db()
      .collection(COLLECTIONS.invitations)
      .doc(inv1.invitationId)
      .update({ expiresAt: Timestamp.fromMillis(Date.now() - 60_000) });

    const expiredPreview = await call<{ status: string }>(null, "getInvitationByToken", { token: raw1 });
    expect(expiredPreview.status).toBe("expired");
    await expectError(call(expiredUserToken, "acceptInvitation", { token: raw1 }), "BUSINESS_RULE", "INVITE_EXPIRED");

    // Regenerate the expired invitation → new token works
    const regen = await call<{ invitationId: string; invitePath: string }>(adminToken, "regenerateInvitation", {
      invitationId: inv1.invitationId,
      expiresInHours: 24,
    });
    const rawRegen = regen.invitePath.split("/").pop()!;
    expect(rawRegen).not.toBe(raw1);

    // Revoke the regenerated invitation → revoked status and acceptance blocked
    await call(adminToken, "revokeInvitation", { invitationId: regen.invitationId, reason: "Role changed" });
    const revokedPreview = await call<{ status: string }>(null, "getInvitationByToken", { token: rawRegen });
    expect(revokedPreview.status).toBe("revoked");
    await expectError(
      call(expiredUserToken, "acceptInvitation", { token: rawRegen }),
      "BUSINESS_RULE",
      "INVITE_REVOKED",
    );

    // Regenerate a pending invite → old pending invite is atomically revoked while new token succeeds
    const invPending = await call<{ invitationId: string; invitePath: string }>(adminToken, "createStaffInvitation", {
      displayName: "Pending Staff",
      email: expiredEmail,
      designation: "technician",
      permissions: ["dashboard.view", "services.view"],
    });
    const rawOld = invPending.invitePath.split("/").pop()!;
    const invFresh = await call<{ invitationId: string; invitePath: string }>(adminToken, "regenerateInvitation", {
      invitationId: invPending.invitationId,
    });
    const rawFresh = invFresh.invitePath.split("/").pop()!;

    await expectError(
      call(expiredUserToken, "acceptInvitation", { token: rawOld }),
      "BUSINESS_RULE",
      "INVITE_REVOKED",
    );
    const accepted = await call<{ role: string }>(expiredUserToken, "acceptInvitation", { token: rawFresh });
    expect(accepted.role).toBe("staff");
  });
});

describe("Phase 3 E2E: Dealer invitation acceptance, cross-dealer isolation, and invoice PDF authorization", () => {
  let dealerAToken: string;
  let dealerBToken: string;
  let dealerAId: string;
  let dealerAUid: string;
  let dealerBUid: string;
  let dealerASubmissionId: string;
  let dealerAOrderId: string;
  let dealerAServiceId: string;
  let dealerAEstimateId: string;
  let dealerAInvoiceId: string;

  it("onboards Dealer A (restricted permissions) and Dealer B via Phase 3 dealer invitations", async () => {
    const emailA = "dealer-a@partner.test";
    const emailB = "dealer-b@partner.test";
    const passA = "DealerA-pass-2026!";
    const passB = "DealerB-pass-2026!";

    dealerAUid = (await adminAuth().createUser({ email: emailA, password: passA, emailVerified: true })).uid;
    dealerBUid = (await adminAuth().createUser({ email: emailB, password: passB, emailVerified: true })).uid;

    const invA = await call<{ invitePath: string }>(adminToken, "createDealerInvitation", {
      ownerName: "Anil Kumar",
      businessName: "Alpha Computers",
      email: emailA,
      phone: "9333300001",
      businessType: "retail_shop",
      discountBps: 500,
      // Explicitly omit dealer.invoices.view initially
      dealerPermissions: ["dealer.submissions.create", "dealer.orders.create"],
    });
    const invB = await call<{ invitePath: string }>(adminToken, "createDealerInvitation", {
      ownerName: "Bhanu Prasad",
      businessName: "Beta Laptops",
      email: emailB,
      phone: "9333300002",
      businessType: "retail_shop",
      discountBps: 800,
      dealerPermissions: [
        "dealer.submissions.create",
        "dealer.orders.create",
        "dealer.invoices.view",
        "dealer.inventory.view",
        "dealer.catalogue.view",
      ],
    });

    dealerAToken = await signInWithPassword(emailA, passA);
    dealerBToken = await signInWithPassword(emailB, passB);

    const accA = await call<{ dealerId: string; dealerCode: string; role: string }>(dealerAToken, "acceptInvitation", {
      token: invA.invitePath.split("/").pop()!,
    });
    const accB = await call<{ dealerId: string; dealerCode: string; role: string }>(dealerBToken, "acceptInvitation", {
      token: invB.invitePath.split("/").pop()!,
    });

    expect(accA.role).toBe("dealer");
    expect(accA.dealerCode).toMatch(/^DLR-\d{4}-\d{6}$/);
    expect(accB.role).toBe("dealer");
    expect(accB.dealerId).not.toBe(accA.dealerId);
    dealerAId = accA.dealerId;

    // Refresh tokens after custom claims sync
    dealerAToken = await signInWithPassword(emailA, passA);
    dealerBToken = await signInWithPassword(emailB, passB);

    const profileA = (await db().collection(COLLECTIONS.dealerProfiles).doc(dealerAId).get()).data()!;
    expect(profileA.status).toBe("active");
    expect(profileA.dealerPermissions).toEqual(["dealer.submissions.create", "dealer.orders.create"]);
  });

  it("blocks Dealer B from modifying, cancelling, approving, or downloading Dealer A's data and enforces invoice PDF authorization", async () => {
    // Dealer A creates a draft submission and an order
    const subA = await call<{ submissionId: string }>(dealerAToken, "createDealerSubmission", {
      endCustomerName: "End Customer A",
      endCustomerPhone: "9444400001",
      laptop: { brand: "HP", model: "EliteBook 840" },
      problemCategory: "motherboard",
      description: "Motherboard short circuit after power surge at office.",
      physicalCondition: "Good condition",
      preferredLocale: "en",
      asDraft: true,
      clientRequestId: rid(),
    });
    dealerASubmissionId = subA.submissionId;

    const item = await call<{ itemId: string }>(adminToken, "createInventoryItem", {
      name: "HP 65W USB-C Adapter",
      sku: "HP-ADP-65",
      category: "charger",
      purchaseCostPaise: 90000,
      sellingPricePaise: 140000,
      minStock: 2,
    });
    const ordA = await call<{ orderId: string }>(dealerAToken, "createDealerOrder", {
      kind: "inventory_part",
      itemId: item.itemId,
      itemTitle: "HP 65W USB-C Adapter",
      sku: "HP-ADP-65",
      quantity: 1,
      clientRequestId: rid(),
    });
    dealerAOrderId = ordA.orderId;
    await call(adminToken, "quoteDealerOrder", { orderId: dealerAOrderId, quotedUnitPricePaise: 130000 });

    // Dealer B attempts cross-dealer mutations on Dealer A's submission and order
    await expectError(
      call(dealerBToken, "updateDealerSubmission", {
        submissionId: dealerASubmissionId,
        description: "Tampered by Dealer B across tenant boundary.",
      }),
      "NOT_FOUND",
    );
    await expectError(
      call(dealerBToken, "reviewDealerSubmission", {
        submissionId: dealerASubmissionId,
        action: "cancel",
        note: "Malicious cancel",
      }),
      "NOT_FOUND",
    );
    await expectError(
      call(dealerBToken, "respondDealerOrder", {
        orderId: dealerAOrderId,
        decision: "approve",
      }),
      "FORBIDDEN",
    );

    // Dealer A submits → Admin accepts → converts to service → publishes estimate
    await call(dealerAToken, "updateDealerSubmission", { submissionId: dealerASubmissionId, submit: true });
    await call(adminToken, "reviewDealerSubmission", {
      submissionId: dealerASubmissionId,
      action: "accept",
      dealerPricePaise: 250000,
    });
    const svc = await call<{ serviceId: string }>(adminToken, "convertDealerSubmissionToService", {
      submissionId: dealerASubmissionId,
    });
    dealerAServiceId = svc.serviceId;
    await call(adminToken, "completeServiceIntake", {
      serviceId: dealerAServiceId,
      intake: {
        deviceCondition: "good",
        screenCondition: "good",
        bodyCondition: "good",
        keyboardCondition: "good",
        powerCondition: "no_power",
        chargerReceived: false,
        customerReportedIssue: "No power",
        photos: [],
        customerAcknowledged: true,
      },
    });
    const adminUid = (await adminAuth().getUserByEmail(ADMIN.email)).uid;
    await call(adminToken, "assignTechnician", { serviceId: dealerAServiceId, technicianId: adminUid });
    await call(adminToken, "createDiagnosis", {
      serviceId: dealerAServiceId,
      inspectionFindings: "Shorted MOSFET on main power rail",
      rootCause: "Power rail short",
      recommendedRepair: "Replace MOSFET and test",
      estimatedLabourPaise: 150000,
      estimatedHours: 2,
    });
    const est = await call<{ estimateId: string }>(adminToken, "publishEstimate", {
      serviceId: dealerAServiceId,
      lines: [{ type: "labour", description: "Board repair", quantity: 1, unitPricePaise: 211864 }],
      discountPaise: 0,
      validUntil: nextWorkingDay(7),
    });
    dealerAEstimateId = est.estimateId;

    // Dealer B cannot approve or reject Dealer A's estimate
    await expectError(
      call(dealerBToken, "recordCustomerApproval", {
        estimateId: dealerAEstimateId,
        version: 1,
        decision: "approve",
        channel: "portal",
      }),
      "NOT_FOUND",
    );

    // Public Repair ID tracking MUST block dealer jobs completely
    const dealerJob = (await db().collection(COLLECTIONS.serviceJobs).doc(dealerAServiceId).get()).data()!;
    await expectError(call(null, "trackByRepairId", { repairId: dealerJob.repairId }), "NOT_FOUND");

    // Dealer A approves their own estimate → Admin generates invoice
    await call(dealerAToken, "recordCustomerApproval", {
      estimateId: dealerAEstimateId,
      version: 1,
      decision: "approve",
      channel: "portal",
    });
    const inv = await call<{ invoiceId: string }>(adminToken, "generateInvoice", { serviceId: dealerAServiceId });
    dealerAInvoiceId = inv.invoiceId;

    // Invoice PDF authorization checks (live Firestore + dealerPermissions):
    const callerAdmin = (await loadCaller(adminUid))!;
    const callerDealerA = (await loadCaller(dealerAUid))!;
    const callerDealerB = (await loadCaller(dealerBUid))!;
    const staffUid = (await adminAuth().getUserByEmail("invited-tech@rajeshlaptops.test")).uid;
    const callerRestrictedStaff = (await loadCaller(staffUid))!;

    // 1. Restricted staff (no invoices.view) → denied
    await expectError(getAuthorizedInvoicePdf(dealerAInvoiceId, callerRestrictedStaff), "NOT_FOUND");
    // 2. Dealer B (has dealer.invoices.view, wrong dealerId) → denied
    await expectError(getAuthorizedInvoicePdf(dealerAInvoiceId, callerDealerB), "NOT_FOUND");
    // 3. Dealer A (owns invoice, lacks dealer.invoices.view) → denied
    await expectError(getAuthorizedInvoicePdf(dealerAInvoiceId, callerDealerA), "NOT_FOUND");
    // 4. Admin grants dealer.invoices.view to Dealer A → allowed & renders PDF
    await call(adminToken, "updateDealer", {
      dealerId: dealerAId,
      dealerPermissions: ["dealer.submissions.create", "dealer.orders.create", "dealer.invoices.view"],
    });
    const pdfDealerA = await getAuthorizedInvoicePdf(dealerAInvoiceId, callerDealerA);
    expect(Buffer.from(pdfDealerA.bytes.slice(0, 5)).toString("ascii")).toBe("%PDF-");
    // 5. Admin always allowed
    const pdfAdmin = await getAuthorizedInvoicePdf(dealerAInvoiceId, callerAdmin);
    expect(pdfAdmin.bytes.byteLength).toBeGreaterThan(100);
    // 6. Suspending Dealer A profile immediately revokes PDF access
    await db().collection(COLLECTIONS.dealerProfiles).doc(dealerAId).update({ status: "suspended" });
    await expectError(getAuthorizedInvoicePdf(dealerAInvoiceId, callerDealerA), "NOT_FOUND");
  });
});

describe("Phase 2 E2E: Public Repair ID tracking & estimate approval token expiry, revocation, and replay", () => {
  it("tracks customer jobs safely without leaking PII/internal notes and enforces approval token expiry, superseding revocation, and concurrent single-use replay", async () => {
    const walkIn = await call<{ serviceId: string }>(adminToken, "createWalkInService", {
      customer: {
        name: "Sita Devi",
        phone: "9555512345",
        email: "sita.private@example.com",
        preferredLocale: "en",
        whatsappConsent: false,
      },
      laptop: { brand: "Apple", model: "MacBook Air M2", serialNumber: "C02SECRET123" },
      problemCategory: "display",
      problemDescription: "Cracked Retina screen panel needs full lid assembly replacement.",
      intake: {
        deviceCondition: "damaged",
        screenCondition: "damaged",
        bodyCondition: "good",
        keyboardCondition: "good",
        powerCondition: "powers_on",
        chargerReceived: true,
        customerReportedIssue: "Broken screen",
        photos: [],
        customerAcknowledged: true,
      },
      clientRequestId: rid(),
    });
    const serviceId = walkIn.serviceId;
    const adminUid = (await adminAuth().getUserByEmail(ADMIN.email)).uid;
    await call(adminToken, "assignTechnician", { serviceId, technicianId: adminUid });
    await call(adminToken, "addInternalNote", { serviceId, note: "INTERNAL-SECRET-MARGIN-NOTE" });
    await call(adminToken, "addServiceTimelineEvent", {
      serviceId,
      note: "INTERNAL-TIMELINE-ONLY-NOTE",
      visibility: "internal",
      attachments: [],
    });
    await call(adminToken, "createDiagnosis", {
      serviceId,
      inspectionFindings: "LCD cracked",
      rootCause: "Impact damage",
      recommendedRepair: "Replace display assembly",
      estimatedLabourPaise: 100000,
      estimatedHours: 2,
    });

    // Public Repair ID tracking returns customer-safe info only
    const job = (await db().collection(COLLECTIONS.serviceJobs).doc(serviceId).get()).data()!;
    const tracked = await call<Record<string, unknown>>(null, "trackByRepairId", { repairId: job.repairId });
    const serialized = JSON.stringify(tracked);
    expect(tracked.repairId).toBe(job.repairId);
    expect(tracked.laptop).toBe("Apple MacBook Air M2");
    expect(serialized).not.toContain("9555512345");
    expect(serialized).not.toContain("sita.private@example.com");
    expect(serialized).not.toContain("INTERNAL-SECRET-MARGIN-NOTE");
    expect(serialized).not.toContain("INTERNAL-TIMELINE-ONLY-NOTE");

    // 1. Publish Estimate v1 → Token 1
    const est1 = await call<{ approvalPath: string }>(adminToken, "publishEstimate", {
      serviceId,
      lines: [{ type: "part", description: "Display assembly", quantity: 1, unitPricePaise: 2500000 }],
      discountPaise: 0,
      validUntil: nextWorkingDay(10),
    });
    const tok1 = est1.approvalPath.split("/").pop()!;

    // 2. Publish Estimate v2 → Token 1 must be atomically revoked
    const est2 = await call<{ approvalPath: string }>(adminToken, "publishEstimate", {
      serviceId,
      lines: [{ type: "part", description: "Display assembly (revised)", quantity: 1, unitPricePaise: 2200000 }],
      discountPaise: 0,
      validUntil: nextWorkingDay(10),
    });
    const tok2 = est2.approvalPath.split("/").pop()!;

    const view1 = await call<{ state: string }>(null, "getEstimateByApprovalToken", { token: tok1 });
    expect(view1.state).toBe("REVOKED");
    await expectError(
      call(null, "decideEstimateByToken", { token: tok1, decision: "approve" }),
      "CONFLICT",
      "TOKEN_REVOKED",
    );

    // 3. Expire Token 2 by backdating expiresAt → must return EXPIRED and reject decision
    await db()
      .collection(COLLECTIONS.estimateApprovalTokens)
      .doc(sha256(tok2))
      .update({ expiresAt: Timestamp.fromMillis(Date.now() - 5_000) });

    const view2 = await call<{ state: string }>(null, "getEstimateByApprovalToken", { token: tok2 });
    expect(view2.state).toBe("EXPIRED");
    await expectError(
      call(null, "decideEstimateByToken", { token: tok2, decision: "approve" }),
      "BUSINESS_RULE",
      "TOKEN_EXPIRED",
    );

    // 4. Publish Estimate v3 → concurrent replay attack: only ONE transactional consumption succeeds
    const est3 = await call<{ approvalPath: string }>(adminToken, "publishEstimate", {
      serviceId,
      lines: [{ type: "part", description: "Display assembly (final)", quantity: 1, unitPricePaise: 2100000 }],
      discountPaise: 0,
      validUntil: nextWorkingDay(10),
    });
    const tok3 = est3.approvalPath.split("/").pop()!;

    const [r1, r2] = await Promise.allSettled([
      call(null, "decideEstimateByToken", { token: tok3, decision: "approve", note: "First click" }),
      call(null, "decideEstimateByToken", { token: tok3, decision: "reject", note: "Replay race" }),
    ]);
    expect([r1, r2].filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect([r1, r2].filter((r) => r.status === "rejected")).toHaveLength(1);

    // Subsequent replay is strictly rejected as TOKEN_USED
    await expectError(
      call(null, "decideEstimateByToken", { token: tok3, decision: "approve" }),
      "CONFLICT",
      "TOKEN_USED",
    );
    const view3 = await call<{ state: string }>(null, "getEstimateByApprovalToken", { token: tok3 });
    expect(view3.state).toBe("USED");
  });
});
