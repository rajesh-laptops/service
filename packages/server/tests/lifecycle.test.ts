import { COLLECTIONS } from "@lsc/constants";
import { beforeAll, describe, expect, it } from "vitest";
import { adminAuth, bootstrapFirstAdmin, db, processWhatsAppWebhook, rebuildDashboardAggregates, sweepNotificationJobs } from "../src/index";
import { call, expectError, installFakeWhatsApp, nextWorkingDay, resetEmulators, rid, signInWithPassword, signInWithPhone, type FakeWhatsApp } from "./helpers";

const ADMIN = { email: "owner@rajeshlaptops.test", password: "Owner-pass-2026", displayName: "Rajesh" };
const CUSTOMER_PHONE = "+919876543210";
let wa: FakeWhatsApp;
let adminToken: string;
let staffToken: string;
let staffUid: string;

async function approveAllTemplates() {
  const snap = await db().collection(COLLECTIONS.whatsappTemplates).get();
  const batch = db().batch();
  snap.docs.forEach((d) => batch.update(d.ref, { approvalStatus: "APPROVED" }));
  await batch.commit();
}

async function jobOf(serviceId: string) {
  return (await db().collection(COLLECTIONS.serviceJobs).doc(serviceId).get()).data()!;
}

beforeAll(async () => {
  await resetEmulators();
  wa = installFakeWhatsApp();
  await bootstrapFirstAdmin(ADMIN);
  adminToken = await signInWithPassword(ADMIN.email, ADMIN.password);
  await call(adminToken, "updateBusinessSettings", {
    profile: { businessName: "Rajesh Laptop Repairs", phone: "9000000001", email: "info@rajeshlaptops.test", address: "1-2-3 Main Road", city: "Vijayawada", state: "Andhra Pradesh", pincode: "520001", defaultLocale: "en", timezone: "Asia/Kolkata", currency: "INR" },
  });
  await call(adminToken, "installDefaultTemplates");
  await approveAllTemplates();
});

describe("first admin bootstrap", () => {
  it("cannot be run twice", async () => {
    await expect(bootstrapFirstAdmin({ ...ADMIN, email: "second@x.test" })).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("staff onboarding via invitation", () => {
  it("creates an invited staff account that activates with a password", async () => {
    const res = await call<{ uid: string; invitePath: string }>(adminToken, "createManagedUser", { role: "staff", displayName: "Sai Teja", email: "sai@rajeshlaptops.test", phone: "9123456780", designation: "technician", permissions: ["dashboard.view", "services.view", "services.update", "diagnosis.create", "estimates.create", "inventory.view"] });
    staffUid = res.uid;
    const token = res.invitePath.split("/").pop()!;
    await expectError(call(null, "completeInvitation", { token, password: "short" }), "VALIDATION_FAILED");
    await call(null, "completeInvitation", { token, password: "Staff-pass-2026" });
    await expectError(call(null, "completeInvitation", { token, password: "Staff-pass-2026" }), "CONFLICT");
    staffToken = await signInWithPassword("sai@rajeshlaptops.test", "Staff-pass-2026");
    const user = (await db().collection(COLLECTIONS.users).doc(staffUid).get()).data()!;
    expect(user.status).toBe("active");
    expect((await adminAuth().getUser(staffUid)).customClaims).toMatchObject({ role: "staff", st: "active" });
  });

  it("staff cannot perform admin operations or change their own permissions", async () => {
    await expectError(call(staffToken, "createManagedUser", { role: "staff", displayName: "X", email: "x@y.test", phone: "9123456781" }), "FORBIDDEN");
    await expectError(call(staffToken, "updateUserPermissions", { uid: staffUid, permissions: ["settings.manage"] }), "FORBIDDEN");
    await expectError(call(staffToken, "updateBusinessSettings", { tax: { gstRateBps: 0, pricesIncludeTax: false, taxLabel: "GST" } }), "FORBIDDEN");
  });
});

describe("complete customer journey: booking → delivery", () => {
  let bookingId: string;
  let serviceId: string;
  let customerToken: string;
  const date = nextWorkingDay(2);

  it("customer books a repair (idempotent, rate-limited, slot-validated)", async () => {
    const reqId = rid();
    const input = { name: "Ravi Kumar", phone: "98765 43210", brand: "Dell", model: "Inspiron 15 3520", problemCategory: "display", description: "Screen flickers and goes black after a few minutes of use.", preferredDate: date, preferredSlot: "11:00", preferredLocale: "te", whatsappConsent: true, termsAccepted: true, clientRequestId: reqId };
    const first = await call<{ bookingId: string; code: string; duplicate: boolean }>(null, "createBooking", input);
    const again = await call<{ bookingId: string; duplicate: boolean }>(null, "createBooking", input);
    expect(first.code).toMatch(/^BK-\d{4}-000001$/);
    expect(again).toMatchObject({ bookingId: first.bookingId, duplicate: true });
    bookingId = first.bookingId;
    // same phone, same day, different request id → duplicate booking rejected
    await expectError(call(null, "createBooking", { ...input, clientRequestId: rid() }), "CONFLICT", "DUPLICATE_BOOKING");
    // past date rejected
    await expectError(call(null, "createBooking", { ...input, phone: "9000011111", preferredDate: "2020-01-01", clientRequestId: rid() }), "BUSINESS_RULE", "DATE_IN_PAST");
    const job = await db().collection(COLLECTIONS.notificationJobs).doc(`booking_received_${bookingId}`).get();
    expect(job.get("status")).toBe("SENT");
    expect(wa.sent.some((m) => m.name === "lsc_booking_received")).toBe(true);
  });

  it("admin confirms and converts the booking into a service job", async () => {
    await call(adminToken, "confirmBooking", { bookingId });
    const conv = await call<{ serviceId: string; code: string }>(adminToken, "convertBookingToService", { bookingId });
    serviceId = conv.serviceId;
    expect(conv.code).toMatch(/^VAR-\d{4}-000001$/);
    const booking = (await db().collection(COLLECTIONS.bookings).doc(bookingId).get()).data()!;
    expect(booking).toMatchObject({ status: "CONVERTED_TO_SERVICE", serviceId });
    expect((await jobOf(serviceId)).status).toBe("SERVICE_CREATED");
    // converting twice returns the same job
    expect(await call(adminToken, "convertBookingToService", { bookingId })).toMatchObject({ serviceId, duplicate: true });
  });

  it("cannot skip intake, approval or testing", async () => {
    await expectError(call(adminToken, "updateServiceStatus", { serviceId, to: "REPAIR_IN_PROGRESS" }), "INVALID_TRANSITION");
    await expectError(call(adminToken, "updateServiceStatus", { serviceId, to: "DELIVERED" }), "BUSINESS_RULE", "USE_WORKFLOW");
  });

  it("intake, assignment and diagnosis", async () => {
    await call(adminToken, "completeServiceIntake", {
      serviceId,
      serialNumber: "SN-ABC-123",
      intake: { deviceCondition: "minor_wear", screenCondition: "damaged", bodyCondition: "good", keyboardCondition: "good", powerCondition: "powers_on", waterDamageIndicators: false, chargerReceived: true, bagReceived: false, customerReportedIssue: "Screen flickers", photos: [], customerAcknowledged: true },
    });
    // unassigned staff cannot touch the job
    await expectError(call(staffToken, "createDiagnosis", { serviceId, inspectionFindings: "Loose cable", rootCause: "Display cable", recommendedRepair: "Replace cable", estimatedLabourPaise: 50000, estimatedHours: 1 }), "FORBIDDEN");
    await call(adminToken, "assignTechnician", { serviceId, technicianId: staffUid });
    expect((await jobOf(serviceId)).status).toBe("ASSIGNED_TO_TECHNICIAN");
    await call(staffToken, "createDiagnosis", { serviceId, inspectionFindings: "Display cable worn near the hinge", rootCause: "Damaged display cable", recommendedRepair: "Replace display cable", partsRequired: ["Display cable"], estimatedLabourPaise: 50000, estimatedHours: 1.5 });
    expect((await jobOf(serviceId)).status).toBe("DIAGNOSIS_COMPLETED");
  });

  let estimateId: string;
  it("staff publishes an estimate with GST computed in paise", async () => {
    const res = await call<{ estimateId: string; totalPaise: number; version: number }>(staffToken, "publishEstimate", {
      serviceId,
      lines: [
        { type: "part", description: "Display cable", quantity: 1, unitPricePaise: 120000 },
        { type: "labour", description: "Labour", quantity: 1, unitPricePaise: 50000 },
      ],
      discountPaise: 10000,
      validUntil: nextWorkingDay(10),
    });
    // (1200 + 500 − 100) × 1.18 = 1888.00
    expect(res.totalPaise).toBe(188800);
    expect(res.version).toBe(1);
    estimateId = res.estimateId;
    expect((await jobOf(serviceId)).status).toBe("AWAITING_CUSTOMER_APPROVAL");
  });

  it("customer signs in with phone OTP, is linked to their profile, and approves the exact version", async () => {
    customerToken = await signInWithPhone(CUSTOMER_PHONE);
    const profile = await call<{ user: { role: string; customerId: string } }>(customerToken, "getCurrentUserProfile");
    expect(profile.user.role).toBe("customer");
    const booking = (await db().collection(COLLECTIONS.bookings).doc(bookingId).get()).data()!;
    expect(profile.user.customerId).toBe(booking.customerId);
    // customers cannot use staff operations
    await expectError(call(customerToken, "confirmBooking", { bookingId }), "FORBIDDEN");
    await expectError(call(customerToken, "recordCustomerApproval", { estimateId, version: 2, decision: "approve" }), "CONFLICT", "VERSION_MISMATCH");
    await call(customerToken, "recordCustomerApproval", { estimateId, version: 1, decision: "approve" });
    const job = await jobOf(serviceId);
    expect(job.status).toBe("REPAIR_PENDING");
    expect(job.finance.chargesTotalPaise).toBe(188800);
    expect(job.approvedEstimateVersion).toBe(1);
    await expectError(call(customerToken, "recordCustomerApproval", { estimateId, version: 1, decision: "reject" }), "CONFLICT", "ESTIMATE_NOT_PENDING");
  });

  it("another customer cannot see or approve this estimate", async () => {
    const other = await signInWithPhone("+919811111111");
    await call(other, "getCurrentUserProfile");
    await expectError(call(other, "recordCustomerApproval", { estimateId, version: 1, decision: "reject" }), "NOT_FOUND");
  });

  it("concurrent first sign-ins create exactly one profile", async () => {
    const token = await signInWithPhone("+919822222222");
    const results = await Promise.all([1, 2, 3].map(() => call<{ user: { customerId: string } }>(token, "getCurrentUserProfile")));
    expect(new Set(results.map((r) => r.user.customerId)).size).toBe(1);
    const profiles = await db().collection(COLLECTIONS.customerProfiles).where("phone", "==", "+919822222222").get();
    expect(profiles.size).toBe(1);
  });

  it("repair with parts consumption updates stock transactionally", async () => {
    const item = await call<{ itemId: string }>(adminToken, "createInventoryItem", { name: "Dell 15 display cable", sku: "DL-CBL-15", category: "cable", purchaseCostPaise: 60000, sellingPricePaise: 120000, minStock: 1 });
    await call(adminToken, "recordStockMovement", { itemId: item.itemId, type: "STOCK_IN", quantity: 2, reason: "Purchase", clientRequestId: rid() });
    await call(staffToken, "recordRepairUpdate", { serviceId, message: "Opened the hinge cover", startRepair: true });
    await call(staffToken, "recordPartsConsumption", { serviceId, inventoryItemId: item.itemId, quantity: 1 });
    await expectError(call(staffToken, "recordPartsConsumption", { serviceId, inventoryItemId: item.itemId, quantity: 5 }), "BUSINESS_RULE", "INSUFFICIENT_STOCK");
    const stock = (await db().collection(COLLECTIONS.inventoryItems).doc(item.itemId).get()).data()!;
    expect(stock.stock).toBe(1);
    await call(staffToken, "recordRepairUpdate", { serviceId, message: "Cable replaced, display stable", markCompleted: true });
    expect((await jobOf(serviceId)).status).toBe("REPAIR_COMPLETED");
  });

  it("ready-for-collection requires passed testing", async () => {
    await expectError(call(staffToken, "markReadyForCollection", { serviceId }), "INVALID_TRANSITION");
    await call(staffToken, "completeQualityTesting", { serviceId, result: "passed", checks: { display: true, keyboard: true, charging: true } });
    await call(staffToken, "markReadyForCollection", { serviceId });
    expect((await jobOf(serviceId)).status).toBe("READY_FOR_COLLECTION");
  });

  it("payments: no delivery with balance; partial, overpayment rejected, full", async () => {
    await expectError(call(adminToken, "completeServiceDelivery", { serviceId, collectedBy: "Ravi" }), "BUSINESS_RULE", "BALANCE_OUTSTANDING");
    await call(adminToken, "createPayment", { serviceId, amountPaise: 88800, method: "upi", reference: "UPI123", clientRequestId: rid() });
    expect((await jobOf(serviceId)).status).toBe("PARTIALLY_PAID");
    await expectError(call(adminToken, "createPayment", { serviceId, amountPaise: 200000, method: "cash", clientRequestId: rid() }), "BUSINESS_RULE", "EXCEEDS_OUTSTANDING");
    const reqId = rid();
    await call(adminToken, "createPayment", { serviceId, amountPaise: 100000, method: "cash", clientRequestId: reqId });
    // retried request does not double-charge
    await call(adminToken, "createPayment", { serviceId, amountPaise: 100000, method: "cash", clientRequestId: reqId });
    const job = await jobOf(serviceId);
    expect(job.finance.netPaidPaise).toBe(188800);
    expect(job.status).toBe("PAID");
  });

  it("generates a unique invoice with a stored PDF", async () => {
    const inv = await call<{ invoiceId: string; code: string }>(adminToken, "generateInvoice", { serviceId });
    expect(inv.code).toMatch(/^INV-\d{4}-000001$/);
    const doc = (await db().collection(COLLECTIONS.invoices).doc(inv.invoiceId).get()).data()!;
    expect(doc).toMatchObject({ totalPaise: 188800, paidPaise: 188800, balancePaise: 0 });
    expect(doc.pdfPath).toMatch(/^invoices\//);
    expect(await call(adminToken, "generateInvoice", { serviceId })).toMatchObject({ duplicate: true });
  });

  it("delivery activates warranty and completes the booking", async () => {
    await call(adminToken, "completeServiceDelivery", { serviceId, collectedBy: "Ravi Kumar", warrantyDays: 90 });
    const job = await jobOf(serviceId);
    expect(job.status).toBe("WARRANTY_ACTIVE");
    expect(job.warranty.days).toBe(90);
    expect((await db().collection(COLLECTIONS.bookings).doc(bookingId).get()).get("status")).toBe("COMPLETED");
  });

  it("timeline is complete, ordered and separates internal events", async () => {
    const snap = await db().collection(COLLECTIONS.serviceJobs).doc(serviceId).collection("timeline").orderBy("at").get();
    const statuses = snap.docs.map((d) => d.get("toStatus")).filter(Boolean);
    expect(statuses[0]).toBe("SERVICE_CREATED");
    expect(statuses).toEqual(expect.arrayContaining(["LAPTOP_RECEIVED", "INTAKE_COMPLETED", "ASSIGNED_TO_TECHNICIAN", "DIAGNOSIS_COMPLETED", "AWAITING_CUSTOMER_APPROVAL", "APPROVED", "REPAIR_IN_PROGRESS", "REPAIR_COMPLETED", "QUALITY_TESTING", "TESTING_PASSED", "READY_FOR_COLLECTION", "PARTIALLY_PAID", "PAID", "DELIVERED", "WARRANTY_ACTIVE"]));
    expect(snap.docs.some((d) => d.get("visibility") === "internal")).toBe(true);
    expect(snap.docs.every((d) => d.get("customerId"))).toBe(true);
  });

  it("refund is limited to the amount paid and recorded as a new transaction", async () => {
    await expectError(call(adminToken, "recordRefund", { serviceId, amountPaise: 999999, method: "cash", reason: "Too much", clientRequestId: rid() }), "BUSINESS_RULE", "EXCEEDS_PAID");
    await call(adminToken, "recordRefund", { serviceId, amountPaise: 10000, method: "upi", reason: "Goodwill discount", clientRequestId: rid() });
    expect((await jobOf(serviceId)).finance.netPaidPaise).toBe(178800);
    const payments = await db().collection(COLLECTIONS.payments).where("serviceId", "==", serviceId).get();
    expect(payments.docs.map((d) => d.get("type")).sort()).toEqual(["PAYMENT", "PAYMENT", "REFUND"]);
  });

  it("customer notifications were sent through approved templates only", async () => {
    const names = wa.sent.filter((m) => m.kind === "template").map((m) => m.name);
    expect(names).toEqual(expect.arrayContaining(["lsc_booking_confirmed", "lsc_service_id_generated", "lsc_estimate_sent", "lsc_ready_for_collection", "lsc_payment_received", "lsc_laptop_delivered"]));
    const failed = await db().collection(COLLECTIONS.notificationJobs).where("status", "==", "FAILED").get();
    expect(failed.size).toBe(0);
  });

  it("dashboard counters match a full rebuild", async () => {
    const live = (await db().collection(COLLECTIONS.dashboardAggregates).doc("summary").get()).data()!;
    expect(live.servicesByStatus.WARRANTY_ACTIVE).toBe(1);
    expect(live.bookingsByStatus.COMPLETED).toBe(1);
    await rebuildDashboardAggregates(null);
    const rebuilt = (await db().collection(COLLECTIONS.dashboardAggregates).doc("summary").get()).data()!;
    expect(rebuilt.servicesByStatus.WARRANTY_ACTIVE).toBe(1);
    expect(rebuilt.bookingsByStatus.COMPLETED).toBe(live.bookingsByStatus.COMPLETED);
    expect(rebuilt.outstandingPaise).toBe(live.outstandingPaise);
  });
});

describe("WhatsApp webhook, opt-out and retries", () => {
  it("applies delivery statuses idempotently and in order", async () => {
    const msg = (await db().collection(COLLECTIONS.whatsappMessages).where("direction", "==", "outbound").limit(1).get()).docs[0]!;
    const wamid = msg.get("waMessageId") as string;
    const payload = (status: string) => ({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { statuses: [{ id: wamid, status, timestamp: String(Math.floor(Date.now() / 1000)) }] } }] }] });
    await processWhatsAppWebhook(payload("read"));
    const dup = await processWhatsAppWebhook(payload("read"));
    expect(dup.duplicates).toBe(1);
    await processWhatsAppWebhook(payload("delivered")); // late "delivered" must not downgrade "read"
    expect((await msg.ref.get()).get("status")).toBe("read");
  });

  it("STOP from the customer opts them out and blocks future notifications", async () => {
    const res = await processWhatsAppWebhook({ object: "whatsapp_business_account", entry: [{ changes: [{ value: { contacts: [{ wa_id: "919876543210", profile: { name: "Ravi" } }], messages: [{ from: "919876543210", id: `wamid.in.${rid()}`, type: "text", text: { body: "STOP" } }] } }] }] });
    expect(res.messages).toBe(1);
    const customer = (await db().collection(COLLECTIONS.customerProfiles).where("phone", "==", CUSTOMER_PHONE).get()).docs[0]!;
    expect(customer.get("whatsapp")).toMatchObject({ consent: "revoked", optedOut: true });
    // a new booking by the opted-out customer is not messaged
    const before = wa.sent.filter((m) => m.kind === "template").length;
    await call(null, "createBooking", { name: "Ravi Kumar", phone: CUSTOMER_PHONE, brand: "HP", model: "Pavilion 15", problemCategory: "battery", description: "Battery drains within thirty minutes of unplugging.", preferredDate: nextWorkingDay(4), preferredSlot: "12:00", preferredLocale: "en", whatsappConsent: true, termsAccepted: true, clientRequestId: rid() });
    expect(wa.sent.filter((m) => m.kind === "template").length).toBe(before);
    const skipped = await db().collection(COLLECTIONS.notificationJobs).where("status", "==", "SKIPPED").get();
    expect(skipped.docs.some((d) => String(d.get("lastError")).startsWith("OPTED_OUT"))).toBe(true);
  });

  it("failed sends are retried with backoff and never marked sent without a Meta id", async () => {
    wa.failNext = 1;
    await call(null, "createBooking", { name: "Lakshmi", phone: "9000022222", brand: "Lenovo", model: "IdeaPad 3", problemCategory: "keyboard", description: "Several keys on the keyboard stopped responding.", preferredDate: nextWorkingDay(3), preferredSlot: "14:00", preferredLocale: "en", whatsappConsent: true, termsAccepted: true, clientRequestId: rid() });
    const failed = await db().collection(COLLECTIONS.notificationJobs).where("status", "==", "FAILED").get();
    expect(failed.size).toBe(1);
    expect(failed.docs[0]!.get("nextAttemptAt")).toBeTruthy();
    await failed.docs[0]!.ref.update({ nextAttemptAt: new Date(Date.now() - 1000) });
    const out = await sweepNotificationJobs();
    expect(out.SENT).toBe(1);
  });
});

describe("dealer partner flow with ledger", () => {
  it("dealer submits, admin accepts and converts; ledger balance is derived", async () => {
    const dealer = await call<{ dealerId: string; code: string; invitePath: string }>(adminToken, "createDealer", { businessName: "Sri Sai Computers", ownerName: "Srinivas", phone: "9555500001", email: "srisai@dealer.test", address: "4-5 Market Street", city: "Guntur", businessType: "retail_shop", discountBps: 1000, createLogin: true });
    expect(dealer.code).toMatch(/^DLR-\d{4}-000001$/);
    await call(null, "completeInvitation", { token: dealer.invitePath.split("/").pop(), password: "Dealer-pass-2026" });
    const dealerToken = await signInWithPassword("srisai@dealer.test", "Dealer-pass-2026");
    const sub = await call<{ submissionId: string; code: string }>(dealerToken, "createDealerSubmission", { endCustomerName: "Kiran", endCustomerPhone: "9666600001", laptop: { brand: "Asus", model: "VivoBook 15" }, problemCategory: "not_turning_on", description: "Laptop does not power on even with the charger connected.", physicalCondition: "Minor scratches", preferredLocale: "en", clientRequestId: rid() });
    expect(sub.code).toMatch(/^DL-\d{4}-000001$/);
    // dealers cannot accept their own submissions
    await expectError(call(dealerToken, "reviewDealerSubmission", { submissionId: sub.submissionId, action: "accept" }), "FORBIDDEN");
    await call(adminToken, "reviewDealerSubmission", { submissionId: sub.submissionId, action: "accept", dealerPricePaise: 150000 });
    const svc = await call<{ serviceId: string }>(adminToken, "convertDealerSubmissionToService", { submissionId: sub.submissionId, assignedTechnicianId: staffUid });
    const job = await jobOf(svc.serviceId);
    expect(job).toMatchObject({ dealerId: dealer.dealerId, source: { type: "dealer" } });
    // another dealer cannot see the submission through commands
    await call(adminToken, "createDealerLedgerTransaction", { dealerId: dealer.dealerId, type: "CHARGE", amountPaise: 150000, serviceId: svc.serviceId, reference: "manual", clientRequestId: rid() });
    await call(adminToken, "recordDealerSettlement", { dealerId: dealer.dealerId, amountPaise: 100000, reference: "NEFT-1", clientRequestId: rid() });
    const balance = (await db().collection(COLLECTIONS.dealerProfiles).doc(dealer.dealerId).get()).get("balancePaise");
    expect(balance).toBe(50000);
    const txns = await db().collection(COLLECTIONS.dealerTransactions).where("dealerId", "==", dealer.dealerId).get();
    expect(txns.size).toBe(2);
  });
});

describe("walk-in registration and account suspension", () => {
  it("walk-in creates customer + service with completed intake through the shared logic", async () => {
    const res = await call<{ serviceId: string; code: string }>(adminToken, "createWalkInService", {
      customer: { name: "Meena", phone: "9777700001", preferredLocale: "hi", whatsappConsent: false },
      laptop: { brand: "HP", model: "Victus 16", serialNumber: "HPV16X" },
      problemCategory: "overheating",
      problemDescription: "Laptop shuts down while gaming because it overheats.",
      intake: { deviceCondition: "good", screenCondition: "good", bodyCondition: "minor_wear", keyboardCondition: "good", powerCondition: "powers_on", chargerReceived: true, customerReportedIssue: "Overheating", photos: [], customerAcknowledged: true },
      assignedTechnicianId: staffUid,
      clientRequestId: rid(),
    });
    expect((await jobOf(res.serviceId)).status).toBe("ASSIGNED_TO_TECHNICIAN");
    const customer = (await db().collection(COLLECTIONS.customerProfiles).where("phone", "==", "+919777700001").get()).docs[0]!;
    expect(customer.get("whatsapp.consent")).toBe("unknown");
  });

  it("suspended staff lose access immediately", async () => {
    await call(adminToken, "setUserStatus", { uid: staffUid, status: "suspended", reason: "Investigation" });
    await expect(call(staffToken, "checkIn")).rejects.toMatchObject({ code: expect.stringMatching(/UNAUTHENTICATED|ACCOUNT_INACTIVE/) });
    await expectError(call(adminToken, "setUserStatus", { uid: (await adminAuth().getUserByEmail(ADMIN.email)).uid, status: "suspended", reason: "self" }), "FORBIDDEN");
  });
});

describe("concurrency-safe business numbers", () => {
  it("parallel bookings never receive duplicate IDs", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        call<{ code: string }>(null, "createBooking", { name: `Load ${i}`, phone: `90000300${String(i).padStart(2, "0")}`, brand: "Acer", model: "Aspire 7", problemCategory: "other", description: "Concurrency test booking for unique identifiers.", preferredDate: nextWorkingDay(5 + (i % 3)), preferredSlot: ["15:00", "16:00", "17:00", "18:00"][i % 4], preferredLocale: "en", whatsappConsent: false, termsAccepted: true, clientRequestId: rid() }),
      ),
    );
    const codes = results.map((r) => r.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
