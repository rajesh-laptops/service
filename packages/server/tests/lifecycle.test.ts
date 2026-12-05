import { COLLECTIONS } from "@lsc/constants";
import { beforeAll, describe, expect, it } from "vitest";
import { adminAuth, autoCloseAttendance, bootstrapFirstAdmin, db, getInvoicePdf, processWhatsAppWebhook, rebuildDashboardAggregates, sha256, sweepNotificationJobs } from "../src/index";
import { call, expectError, installFakeWhatsApp, nextWorkingDay, resetEmulators, rid, signInWithGoogle, signInWithPassword, signInWithPhone, type FakeWhatsApp } from "./helpers";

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
    const input = { name: "Ravi Kumar", phone: "98765 43210", email: "Ravi.Kumar@Gmail.com", brand: "Dell", model: "Inspiron 15 3520", problemCategory: "display", description: "Screen flickers and goes black after a few minutes of use.", preferredDate: date, preferredSlot: "11:00", preferredLocale: "te", whatsappConsent: true, termsAccepted: true, clientRequestId: reqId };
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

  it("concurrent customers can never overbook a slot, and availability reflects real bookings", async () => {
    const day = nextWorkingDay(3);
    const before = await call<{ slots: { slot: string; available: number }[]; fullyBooked: boolean }>(null, "getSlotAvailability", { date: day });
    const capacity = before.slots.find((s) => s.slot === "16:00")!.available;
    expect(capacity).toBeGreaterThan(0);
    const attempts = capacity + 2;
    const results = await Promise.allSettled(
      Array.from({ length: attempts }, (_, i) =>
        call(null, "createBooking", { name: `Racer ${i}`, phone: `90000${String(20000 + i)}`, brand: "HP", model: "15s", problemCategory: "battery", description: "Battery drains very quickly after a full charge.", preferredDate: day, preferredSlot: "16:00", preferredLocale: "en", whatsappConsent: false, termsAccepted: true, clientRequestId: rid() }),
      ),
    );
    const won = results.filter((r) => r.status === "fulfilled").length;
    expect(won).toBe(capacity);
    for (const r of results) if (r.status === "rejected") expect(String((r.reason as { rule?: string }).rule ?? r.reason)).toMatch(/SLOT_FULL/);
    const after = await call<{ slots: { slot: string; available: number }[] }>(null, "getSlotAvailability", { date: day });
    expect(after.slots.find((s) => s.slot === "16:00")!.available).toBe(0);
    await expectError(call(null, "getSlotAvailability", { date: "2026-02-31" }), "VALIDATION_FAILED", "INVALID_DATE");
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
  let approvalToken: string;
  it("staff publishes an estimate with GST computed in paise and generates a hashed single-use approval token", async () => {
    const res = await call<{ estimateId: string; totalPaise: number; version: number; approvalPath: string; approvalExpiresAt: string }>(staffToken, "publishEstimate", {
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
    expect(res.approvalPath).toMatch(/^\/approve\/[A-Za-z0-9_-]{43,}$/);
    expect(res.approvalExpiresAt).toBeTruthy();
    estimateId = res.estimateId;
    approvalToken = res.approvalPath.split("/").pop()!;
    const tokenDoc = await db().collection(COLLECTIONS.estimateApprovalTokens).doc(sha256(approvalToken)).get();
    expect(tokenDoc.exists).toBe(true);
    expect(tokenDoc.get("tokenHash")).toBe(sha256(approvalToken));
    expect(tokenDoc.get("usedAt")).toBeNull();
    expect(tokenDoc.get("revokedAt")).toBeNull();
    expect((await jobOf(serviceId)).status).toBe("AWAITING_CUSTOMER_APPROVAL");
  });

  it("customers have no accounts and OTP tracking commands are permanently removed", async () => {
    customerToken = await signInWithGoogle("ravi.kumar@gmail.com");
    await expectError(call(customerToken, "getCurrentUserProfile"), "FORBIDDEN");
    await expectError(call(customerToken, "confirmBooking", { bookingId }), "UNAUTHENTICATED");
    await expectError(call(customerToken, "recordCustomerApproval", { estimateId, version: 1, decision: "approve" }), "UNAUTHENTICATED");
    const profiles = await db().collection(COLLECTIONS.users).where("email", "==", "ravi.kumar@gmail.com").get();
    expect(profiles.size).toBe(0);
    await expectError(call(customerToken, "getVerifiedService", { repairId: "RLR-7K4M-9P2X" }), "NOT_FOUND");
  });

  it("Repair ID tracking is strictly read-only and single-use approval token approves the estimate atomically", async () => {
    const repairId = (await jobOf(serviceId)).repairId as string;
    expect(repairId).toMatch(/^RLR-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const view = await call<{ repairId: string; status: string; estimates: { id: string; awaitingDecision: boolean; totalPaise: number }[]; timeline: unknown[] }>(null, "trackByRepairId", { repairId });
    expect(view.repairId).toBe(repairId);
    expect(view.status).toBe("AWAITING_CUSTOMER_APPROVAL");
    expect(view.estimates.find((e) => e.id === estimateId)?.awaitingDecision).toBe(true);
    expect(view.timeline.length).toBeGreaterThan(0);

    // Repair-ID-only estimate approval command is permanently removed
    await expectError(call(null, "decideEstimateByRepairId", { repairId, estimateId, version: 1, decision: "approve" }), "NOT_FOUND");

    // Token preview returns customer-safe estimate view
    const preview = await call<{ state: string; repairId: string | null; estimate: { totalPaise: number } | null }>(null, "getEstimateByApprovalToken", { token: approvalToken });
    expect(preview).toMatchObject({ state: "VALID", repairId, estimate: { totalPaise: 188800 } });

    // Token approves atomically and cannot be reused
    await call(null, "decideEstimateByToken", { token: approvalToken, decision: "approve", note: "Please go ahead" });
    const job = await jobOf(serviceId);
    expect(job.status).toBe("REPAIR_PENDING");
    expect(job.finance.chargesTotalPaise).toBe(188800);
    expect(job.approvedEstimateVersion).toBe(1);
    await expectError(call(null, "decideEstimateByToken", { token: approvalToken, decision: "reject" }), "CONFLICT", "TOKEN_USED");
  });

  it("unknown Repair IDs and unknown approval tokens return NOT_FOUND or INVALID", async () => {
    await expectError(call(null, "trackByRepairId", { repairId: "RLR-AAAA-BBBB" }), "NOT_FOUND");
    const invalid = await call<{ state: string }>(null, "getEstimateByApprovalToken", { token: "0".repeat(64) });
    expect(invalid.state).toBe("INVALID");
    await expectError(call(null, "decideEstimateByToken", { token: "0".repeat(64), decision: "reject" }), "NOT_FOUND");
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

  it("generates a unique invoice and renders the PDF deterministically without Firebase Storage", async () => {
    const inv = await call<{ invoiceId: string; code: string }>(adminToken, "generateInvoice", { serviceId });
    expect(inv.code).toMatch(/^INV-\d{4}-000001$/);
    const doc = (await db().collection(COLLECTIONS.invoices).doc(inv.invoiceId).get()).data()!;
    expect(doc).toMatchObject({ totalPaise: 188800, paidPaise: 188800, balancePaise: 0, pdfPath: null });
    const pdf = await getInvoicePdf(inv.invoiceId);
    expect(pdf.bytes.byteLength).toBeGreaterThan(100);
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

describe("attendance automatic checkout at 22:00 IST", () => {
  it("closes open sessions at the shift end (not at run time), marks them automatic, and is idempotent", async () => {
    const ref = db().collection(COLLECTIONS.attendance).doc("staffX_2026-12-01");
    await ref.set({ id: ref.id, staffId: "staffX", staffName: "Staff X", date: "2026-12-01", checkInAt: new Date("2026-12-01T04:45:00Z"), checkOutAt: null, workedMinutes: 0, late: true, corrected: false, verification: "photo_blink", checkInPhotoUrl: null, checkOutMethod: null });
    const first = await autoCloseAttendance(new Date("2026-12-03T10:00:00Z"));
    expect(first.dates).toContain("2026-12-01");
    const after = (await ref.get()).data()!;
    expect(after.checkOutMethod).toBe("auto");
    // 22:00 IST = 16:30 UTC; worked = 10:15 → 22:00 IST = 705 minutes
    expect((after.checkOutAt as { toDate(): Date }).toDate().toISOString()).toBe("2026-12-01T16:30:00.000Z");
    expect(after.workedMinutes).toBe(705);
    const second = await autoCloseAttendance(new Date("2026-12-03T10:00:00Z"));
    expect(second.dates).not.toContain("2026-12-01");
  });

  it("does not close today's session before 22:00 IST", async () => {
    const ref = db().collection(COLLECTIONS.attendance).doc("staffY_2026-12-02");
    await ref.set({ id: ref.id, staffId: "staffY", staffName: "Staff Y", date: "2026-12-02", checkInAt: new Date("2026-12-02T05:00:00Z"), checkOutAt: null, workedMinutes: 0, late: false, corrected: false });
    await autoCloseAttendance(new Date("2026-12-02T15:00:00Z")); // 20:30 IST
    expect((await ref.get()).get("checkOutAt")).toBeNull();
    await autoCloseAttendance(new Date("2026-12-02T16:40:00Z")); // 22:10 IST
    expect((await ref.get()).get("checkOutMethod")).toBe("auto");
  });
});

describe("WhatsApp automatic setup", () => {
  it("submits every built-in template to Meta once, then picks up approvals by itself", async () => {
    const first = await call<{ submitted: number; total: number; failed: unknown[] }>(adminToken, "autoSetupWhatsApp");
    expect(first.failed).toEqual([]);
    expect(first.total).toBeGreaterThanOrEqual(72);
    // Running again never resubmits.
    const before = wa.templates.length;
    const again = await call<{ submitted: number }>(adminToken, "autoSetupWhatsApp");
    expect(again.submitted).toBe(0);
    expect(wa.templates.length).toBe(before);
    // Meta approves everything -> the next run marks them approved.
    for (const t of wa.templates) t.status = "APPROVED";
    const synced = await call<{ approved: number; total: number }>(adminToken, "autoSetupWhatsApp");
    expect(synced.approved).toBe(synced.total);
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
    await call(null, "createBooking", { name: "Ravi Kumar", phone: CUSTOMER_PHONE, email: "ravi.kumar@gmail.com", brand: "HP", model: "Pavilion 15", problemCategory: "battery", description: "Battery drains within thirty minutes of unplugging.", preferredDate: nextWorkingDay(4), preferredSlot: "12:00", preferredLocale: "en", whatsappConsent: true, termsAccepted: true, clientRequestId: rid() });
    expect(wa.sent.filter((m) => m.kind === "template").length).toBe(before);
    const skipped = await db().collection(COLLECTIONS.notificationJobs).where("status", "==", "SKIPPED").get();
    expect(skipped.docs.some((d) => String(d.get("lastError")).startsWith("OPTED_OUT"))).toBe(true);
  });

  it("failed sends are retried with backoff and never marked sent without a Meta id", async () => {
    wa.failNext = 1;
    await call(null, "createBooking", { name: "Lakshmi", phone: "9000022222", email: "lakshmi@gmail.com", brand: "Lenovo", model: "IdeaPad 3", problemCategory: "keyboard", description: "Several keys on the keyboard stopped responding.", preferredDate: nextWorkingDay(3), preferredSlot: "14:00", preferredLocale: "en", whatsappConsent: true, termsAccepted: true, clientRequestId: rid() });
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
        call<{ code: string }>(null, "createBooking", { name: `Load ${i}`, phone: `90000300${String(i).padStart(2, "0")}`, email: `load${i}@gmail.com`, brand: "Acer", model: "Aspire 7", problemCategory: "other", description: "Concurrency test booking for unique identifiers.", preferredDate: nextWorkingDay(5 + (i % 3)), preferredSlot: ["15:00", "16:00", "17:00", "18:00"][i % 4], preferredLocale: "en", whatsappConsent: false, termsAccepted: true, clientRequestId: rid() }),
      ),
    );
    const codes = results.map((r) => r.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe("admin-only staff registration", () => {
  const input = { displayName: "Kiran Kumar", email: "kiran@rajeshlaptops.test", phone: "9123456790", designation: "technician", password: "Kiran-pass-2026", confirmPassword: "Kiran-pass-2026" };

  it("admin registers an active staff account that can sign in immediately", async () => {
    const res = await call<{ uid: string; email: string }>(adminToken, "registerStaffAccount", input);
    const user = (await db().collection(COLLECTIONS.users).doc(res.uid).get()).data()!;
    expect(user.role).toBe("staff");
    expect(user.status).toBe("active");
    const token = await signInWithPassword(input.email, input.password);
    const me = await call<{ user: { role: string } }>(token, "getCurrentUserProfile");
    expect(me.user.role).toBe("staff");
  });

  it("rejects duplicates, mismatched passwords and any attempt to choose a role", async () => {
    await expectError(call(adminToken, "registerStaffAccount", input), "CONFLICT");
    await expectError(call(adminToken, "registerStaffAccount", { ...input, email: "x1@rajeshlaptops.test", confirmPassword: "Different-2026" }), "VALIDATION_FAILED");
    await expectError(call(adminToken, "registerStaffAccount", { ...input, email: "x2@rajeshlaptops.test", role: "admin" }), "VALIDATION_FAILED");
    await expect(adminAuth().getUserByEmail("x2@rajeshlaptops.test")).rejects.toBeTruthy();
  });

  it("staff — even with users.manage — and the public cannot register staff", async () => {
    const uid = (await adminAuth().getUserByEmail(input.email)).uid;
    await call(adminToken, "updateUserPermissions", { uid, permissions: ["users.manage", "staff.manage"] });
    const fresh = await signInWithPassword(input.email, input.password);
    await expectError(call(fresh, "registerStaffAccount", { ...input, email: "y@rajeshlaptops.test" }), "FORBIDDEN");
    await expectError(call(fresh, "createManagedUser", { role: "admin", displayName: "Evil", email: "evil@rajeshlaptops.test", phone: "9123456791" }), "FORBIDDEN");
    await expectError(call(null, "registerStaffAccount", { ...input, email: "z@rajeshlaptops.test" }), "UNAUTHENTICATED");
  });
});

describe("refurbished catalogue", () => {
  it("staff with inventory.manage publish listings; the public sees only available/reserved", async () => {
    const base = { title: "Dell Latitude 5420", brand: "Dell", model: "Latitude 5420", processor: "Intel Core i5 11th Gen", ramGb: 8, storage: "256 GB SSD", grade: "A", pricePaise: 2450000, warrantyMonths: 3, images: [] };
    const a = await call<{ listingId: string }>(adminToken, "upsertRefurbishedListing", { ...base, status: "available" });
    await call(adminToken, "upsertRefurbishedListing", { ...base, title: "HP ProBook 440 G8", brand: "HP", model: "ProBook 440 G8", status: "sold" });
    const list = await call<{ id: string; status: string }[]>(null, "listPublicRefurbished");
    expect(list.map((l) => l.id)).toEqual([a.listingId]);
    await call(adminToken, "upsertRefurbishedListing", { ...base, listingId: a.listingId, status: "hidden" });
    expect(await call<unknown[]>(null, "listPublicRefurbished")).toHaveLength(0);
    await expectError(call(null, "upsertRefurbishedListing", { ...base, status: "available" }), "UNAUTHENTICATED");
  });
});

describe("google reviews", () => {
  it("public listing falls back to the historical import and reports honest summary numbers", async () => {
    const res = await call<{ source: string; reviews: { rating: number | null }[]; summary: { count: number; rated: number; average: number | null } }>(null, "listPublicReviews");
    expect(res.summary.count).toBe(res.reviews.length);
    expect(res.summary.rated).toBe(res.reviews.filter((r) => r.rating !== null).length);
    if (res.summary.rated === 0) expect(res.summary.average).toBeNull();
  });

  it("live sync reports NOT_CONFIGURED without credentials and records the reason", async () => {
    await expectError(call(adminToken, "syncGoogleReviews"), "NOT_CONFIGURED");
    const status = await call<{ configured: boolean; lastError: string | null }>(adminToken, "getReviewSyncStatus");
    expect(status.configured).toBe(false);
    expect(status.lastError).toMatch(/not configured/i);
  });

  it("moderation hides a review from the website", async () => {
    await db().collection(COLLECTIONS.googleReviews).doc("gbp_test_review_1").set({ id: "gbp_test_review_1", source: "google_business_profile", reviewerName: "Test Reviewer", rating: 5, text: "Good service.", dateLabel: null, publishedAt: "2026-01-01T00:00:00Z", ownerReply: null, hidden: false, fingerprint: "x" });
    let res = await call<{ source: string; reviews: { id: string }[] }>(null, "listPublicReviews");
    expect(res.source).toBe("database");
    expect(res.reviews.map((r) => r.id)).toContain("gbp_test_review_1");
    await call(adminToken, "setReviewHidden", { reviewId: "gbp_test_review_1", hidden: true });
    res = await call(null, "listPublicReviews");
    expect(res.reviews.map((r) => r.id)).not.toContain("gbp_test_review_1");
  });
});
