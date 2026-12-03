/**
 * Dealer laptop sales (Module A) — end-to-end against the Firebase emulators.
 * Run: npm run test:integration   (needs Java 21 + the Firestore/Auth/Storage emulators)
 */
import { COLLECTIONS } from "@lsc/constants";
import { beforeAll, describe, expect, it } from "vitest";
import { bootstrapFirstAdmin, db } from "../src/index";
import { call, expectError, installFakeWhatsApp, resetEmulators, rid, signInWithPassword } from "./helpers";

const ADMIN = { email: "owner@sales.test", password: "Owner-pass-2026", displayName: "Owner" };
let adminToken: string;
let staffToken: string; // staff WITHOUT dealers.manage
let dealerA: { token: string; dealerId: string };
let dealerB: { token: string; dealerId: string };

const pid = () => rid().replace(/[^A-Za-z0-9]/g, "").slice(0, 20).padEnd(20, "x");
const img = (dealerId: string, productId: string, name = "front.jpg") => `dealers/${dealerId}/products/${productId}/${name}`;

function listing(dealerId: string, productId: string, over: Record<string, unknown> = {}) {
  return {
    productId,
    title: "Lenovo ThinkPad T14 i5 16GB 512GB",
    brand: "lenovo",
    model: "ThinkPad T14 Gen 2",
    category: "second_hand",
    condition: "excellent",
    shortDescription: "Lightly used business laptop with charger.",
    description: "ThinkPad T14 in excellent condition. Original charger, battery holds about 5 hours.",
    specifications: { processorBrand: "Intel", processorModel: "Core i5-1135G7", ramGb: 16, storageType: "ssd", storageGb: 512 },
    pricePaise: 3_500_000,
    originalPricePaise: 4_500_000,
    priceNegotiable: true,
    images: [img(dealerId, productId)],
    warranty: { available: true, durationMonths: 3, description: "Dealer warranty" },
    ...over,
  };
}

const product = async (id: string) => (await db().collection(COLLECTIONS.dealerProducts).doc(id).get()).data()!;
const count = async (c: string) => (await db().collection(c).count().get()).data().count;

async function newDealer(n: number) {
  const d = await call<{ dealerId: string; invitePath: string }>(adminToken, "createDealer", { businessName: `Dealer ${n} Laptops`, ownerName: `Owner ${n}`, phone: `955550000${n}`, email: `dealer${n}@sales.test`, address: `${n} Market Street`, city: "Karimnagar", businessType: "retail_shop", discountBps: 0, createLogin: true });
  await call(null, "completeInvitation", { token: d.invitePath.split("/").pop(), password: "Dealer-pass-2026" });
  return { dealerId: d.dealerId, token: await signInWithPassword(`dealer${n}@sales.test`, "Dealer-pass-2026") };
}

beforeAll(async () => {
  await resetEmulators();
  installFakeWhatsApp();
  await bootstrapFirstAdmin(ADMIN);
  adminToken = await signInWithPassword(ADMIN.email, ADMIN.password);
  const staff = await call<{ invitePath: string }>(adminToken, "createManagedUser", { role: "staff", displayName: "Front Desk", email: "desk@sales.test", phone: "9123400001", designation: "front_desk", permissions: ["dashboard.view", "dealers.view"] });
  await call(null, "completeInvitation", { token: staff.invitePath.split("/").pop(), password: "Staff-pass-2026" });
  staffToken = await signInWithPassword("desk@sales.test", "Staff-pass-2026");
  dealerA = await newDealer(1);
  dealerB = await newDealer(2);
});

describe("listing lifecycle: draft → submit → review → public", () => {
  const id = pid();

  it("dealer creates a draft; identity comes from the token, not the input", async () => {
    const res = await call<{ approvalStatus: string }>(dealerA.token, "saveDealerProduct", { ...listing(dealerA.dealerId, id, { images: [] }), dealerId: dealerB.dealerId, approvalStatus: "APPROVED", isPublic: true });
    expect(res.approvalStatus).toBe("DRAFT");
    const p = await product(id);
    expect(p).toMatchObject({ dealerId: dealerA.dealerId, dealerName: "Dealer 1 Laptops", approvalStatus: "DRAFT", publicationStatus: "unpublished", isPublic: false, discountPercent: 22 });
    expect((await call<{ total: number }>(null, "listPublicProducts", {})).total).toBe(0);
  });

  it("cannot be submitted without a photo", async () => {
    await expectError(call(dealerA.token, "submitDealerProduct", { productId: id }), "BUSINESS_RULE", "IMAGES_REQUIRED");
  });

  it("rejects images outside the listing's own folder", async () => {
    await expectError(call(dealerA.token, "saveDealerProduct", listing(dealerA.dealerId, id, { images: [img(dealerB.dealerId, id)] })), "VALIDATION_FAILED");
  });

  it("is submitted for approval with photos", async () => {
    await call(dealerA.token, "saveDealerProduct", listing(dealerA.dealerId, id));
    await call(dealerA.token, "submitDealerProduct", { productId: id });
    expect(await product(id)).toMatchObject({ approvalStatus: "PENDING_APPROVAL", isPublic: false });
    await expectError(call(dealerA.token, "submitDealerProduct", { productId: id }), "INVALID_TRANSITION");
  });

  it("dealers and staff without dealers.manage cannot approve", async () => {
    await expectError(call(dealerA.token, "reviewDealerProduct", { productId: id, action: "approve" }), "FORBIDDEN");
    await expectError(call(staffToken, "reviewDealerProduct", { productId: id, action: "approve" }), "FORBIDDEN");
    await expectError(call(dealerA.token, "setDealerProductPublication", { productId: id, publish: true }), "FORBIDDEN");
  });

  it("rejection needs a reason, stays unpublished, and the dealer can fix and resubmit", async () => {
    await expectError(call(adminToken, "reviewDealerProduct", { productId: id, action: "reject" }), "VALIDATION_FAILED");
    await call(adminToken, "reviewDealerProduct", { productId: id, action: "reject", reason: "Photos are blurry, please retake." });
    expect(await product(id)).toMatchObject({ approvalStatus: "REJECTED", reviewNote: "Photos are blurry, please retake.", isPublic: false });
    expect((await call<{ total: number }>(null, "listPublicProducts", {})).total).toBe(0);
    await call(dealerA.token, "saveDealerProduct", listing(dealerA.dealerId, id, { images: [img(dealerA.dealerId, id, "sharp.jpg")] }));
    await call(dealerA.token, "submitDealerProduct", { productId: id });
    expect((await product(id)).approvalStatus).toBe("PENDING_APPROVAL");
  });

  it("admin approval publishes it; it appears in the catalogue and by slug", async () => {
    await call(adminToken, "reviewDealerProduct", { productId: id, action: "approve", publish: true });
    const p = await product(id);
    expect(p).toMatchObject({ approvalStatus: "APPROVED", publicationStatus: "published", isPublic: true });
    const list = await call<{ items: { id: string; dealer: { businessName: string } }[] }>(null, "listPublicProducts", { category: "second_hand" });
    expect(list.items.map((i) => i.id)).toEqual([id]);
    const one = await call<{ product: Record<string, unknown> } | null>(null, "getPublicProduct", { slug: p.slug });
    expect(one?.product).toMatchObject({ id, discountPercent: 22 });
    expect(one?.product).not.toHaveProperty("viewCount");
    expect(one?.product).not.toHaveProperty("reviewNote");
  });

  it("history and audit log record every review action", async () => {
    const hist = await db().collection(COLLECTIONS.dealerProducts).doc(id).collection("history").get();
    expect(hist.docs.map((d) => d.get("action"))).toEqual(expect.arrayContaining(["created", "submitted", "rejected", "approved_published"]));
    const audits = await db().collection(COLLECTIONS.auditLogs).where("targetId", "==", id).get();
    expect(audits.docs.map((d) => d.get("action"))).toEqual(expect.arrayContaining(["dealerProduct.reject", "dealerProduct.approve"]));
  });

  it("customer-facing edits send it back for re-approval; stock-only edits do not", async () => {
    await call(dealerA.token, "saveDealerProduct", listing(dealerA.dealerId, id, { images: [img(dealerA.dealerId, id, "sharp.jpg")], quantity: 3, priceNegotiable: false }));
    expect(await product(id)).toMatchObject({ approvalStatus: "APPROVED", isPublic: true, quantity: 3 });
    const res = await call<{ reapprovalRequired: boolean }>(dealerA.token, "saveDealerProduct", listing(dealerA.dealerId, id, { images: [img(dealerA.dealerId, id, "sharp.jpg")], pricePaise: 3_000_000 }));
    expect(res.reapprovalRequired).toBe(true);
    expect(await product(id)).toMatchObject({ approvalStatus: "PENDING_APPROVAL", publicationStatus: "unpublished", isPublic: false, reapproval: true });
    await call(adminToken, "reviewDealerProduct", { productId: id, action: "approve", publish: true });
    expect((await product(id)).isPublic).toBe(true);
  });
});

describe("dealer isolation", () => {
  it("another dealer can neither overwrite, change, archive, duplicate nor submit the listing", async () => {
    const id = pid();
    await call(dealerA.token, "saveDealerProduct", listing(dealerA.dealerId, id));
    await expectError(call(dealerB.token, "saveDealerProduct", listing(dealerB.dealerId, id, { images: [img(dealerB.dealerId, id)] })), "NOT_FOUND");
    await expectError(call(dealerB.token, "submitDealerProduct", { productId: id }), "NOT_FOUND");
    await expectError(call(dealerB.token, "setDealerProductAvailability", { productId: id, availability: "sold" }), "NOT_FOUND");
    await expectError(call(dealerB.token, "archiveDealerProduct", { productId: id }), "NOT_FOUND");
    await expectError(call(dealerB.token, "duplicateDealerProduct", { productId: id, newProductId: pid() }), "NOT_FOUND");
    expect(await product(id)).toMatchObject({ dealerId: dealerA.dealerId, approvalStatus: "DRAFT", availability: "available" });
  });

  it("staff without dealers.manage cannot change availability", async () => {
    const id = pid();
    await call(dealerA.token, "saveDealerProduct", listing(dealerA.dealerId, id));
    await expectError(call(staffToken, "setDealerProductAvailability", { productId: id, availability: "unavailable" }), "FORBIDDEN");
  });
});

describe("enquiries, analytics and sold listings", () => {
  const id = pid();
  let slug: string;
  let enquiryId: string;

  beforeAll(async () => {
    await call(dealerA.token, "saveDealerProduct", listing(dealerA.dealerId, id, { title: "HP EliteBook 840 G8 i7" }));
    await call(dealerA.token, "submitDealerProduct", { productId: id });
    await call(adminToken, "reviewDealerProduct", { productId: id, action: "approve", publish: true });
    slug = (await product(id)).slug;
  });

  it("a customer enquiry creates only a dealer enquiry — never a booking, job, order or payment", async () => {
    const before = await Promise.all([COLLECTIONS.bookings, COLLECTIONS.serviceJobs, COLLECTIONS.dealerOrders, COLLECTIONS.payments].map(count));
    const res = await call<{ enquiryId: string }>(null, "submitProductEnquiry", { productId: id, customerName: "Kiran", customerPhone: "9876500001", message: "Is this still available?", preferredContactMethod: "call", clientRequestId: rid() });
    enquiryId = res.enquiryId;
    const after = await Promise.all([COLLECTIONS.bookings, COLLECTIONS.serviceJobs, COLLECTIONS.dealerOrders, COLLECTIONS.payments].map(count));
    expect(after).toEqual(before);
    const e = (await db().collection(COLLECTIONS.productEnquiries).doc(enquiryId).get()).data()!;
    expect(e).toMatchObject({ dealerId: dealerA.dealerId, productId: id, status: "NEW", customerPhone: "+919876500001" });
    expect((await product(id)).enquiryCount).toBe(1);
  });

  it("is idempotent per request id and silently drops honeypot submissions", async () => {
    const reqId = rid();
    const input = { productId: id, customerName: "Ravi", customerPhone: "9876500002", message: "Interested", clientRequestId: reqId };
    const a = await call<{ enquiryId: string }>(null, "submitProductEnquiry", input);
    const b = await call<{ enquiryId: string }>(null, "submitProductEnquiry", input);
    expect(a.enquiryId).toBe(b.enquiryId);
    const n = await count(COLLECTIONS.productEnquiries);
    await call(null, "submitProductEnquiry", { ...input, clientRequestId: rid(), website: "http://spam.example" });
    expect(await count(COLLECTIONS.productEnquiries)).toBe(n);
  });

  it("only the owning dealer (or dealers.manage staff) can update an enquiry, along valid transitions", async () => {
    await expectError(call(dealerB.token, "updateProductEnquiry", { enquiryId, status: "CONTACTED" }), "NOT_FOUND");
    await expectError(call(staffToken, "updateProductEnquiry", { enquiryId, status: "CONTACTED" }), "FORBIDDEN");
    await expectError(call(dealerA.token, "updateProductEnquiry", { enquiryId, status: "CONVERTED" }), "BUSINESS_RULE", "INVALID_ENQUIRY_TRANSITION");
    await call(dealerA.token, "updateProductEnquiry", { enquiryId, status: "CONTACTED", note: "Called, visiting Saturday", followUpDate: "2027-01-10" });
    const e = (await db().collection(COLLECTIONS.productEnquiries).doc(enquiryId).get()).data()!;
    expect(e).toMatchObject({ status: "CONTACTED", lastNote: "Called, visiting Saturday" });
    expect(e.followUpAt).toBeTruthy();
  });

  it("counts views once per visitor per day", async () => {
    const v1 = "visitor-aaaaaaaaaaaaaaaa";
    await call(null, "recordProductEvent", { productId: id, type: "view", visitorId: v1 });
    await call(null, "recordProductEvent", { productId: id, type: "view", visitorId: v1 });
    await call(null, "recordProductEvent", { productId: id, type: "view", visitorId: "visitor-bbbbbbbbbbbbbbbb" });
    await call(null, "recordProductEvent", { productId: id, type: "whatsapp_click", visitorId: v1 });
    expect(await product(id)).toMatchObject({ viewCount: 2, whatsappClickCount: 1, callClickCount: 0 });
  });

  it("marking sold removes it from available results immediately, keeps history and enquiries", async () => {
    await call(dealerA.token, "setDealerProductAvailability", { productId: id, availability: "sold" });
    const p = await product(id);
    expect(p).toMatchObject({ availability: "sold", isPublic: false });
    expect(p.soldAt).toBeTruthy();
    const list = await call<{ items: { id: string }[] }>(null, "listPublicProducts", {});
    expect(list.items.map((i) => i.id)).not.toContain(id);
    const one = await call<{ product: { availability: string } } | null>(null, "getPublicProduct", { slug });
    expect(one?.product.availability).toBe("sold");
    await expectError(call(null, "submitProductEnquiry", { productId: id, customerName: "Late", customerPhone: "9876500003", message: "Still there?", clientRequestId: rid() }), "BUSINESS_RULE", "PRODUCT_NOT_AVAILABLE");
    expect((await db().collection(COLLECTIONS.productEnquiries).doc(enquiryId).get()).exists).toBe(true);
    await expectError(call(dealerA.token, "setDealerProductAvailability", { productId: id, availability: "available" }), "INVALID_TRANSITION", "PRODUCT_SOLD");
    await expectError(call(adminToken, "setDealerProductPublication", { productId: id, publish: true }), "INVALID_TRANSITION");
  });

  it("a suspended dealer's listings drop out of the public catalogue", async () => {
    const id2 = pid();
    await call(dealerB.token, "saveDealerProduct", listing(dealerB.dealerId, id2));
    await call(dealerB.token, "submitDealerProduct", { productId: id2 });
    await call(adminToken, "reviewDealerProduct", { productId: id2, action: "approve", publish: true });
    expect((await call<{ items: { id: string }[] }>(null, "listPublicProducts", {})).items.map((i) => i.id)).toContain(id2);
    await db().collection(COLLECTIONS.dealerProfiles).doc(dealerB.dealerId).update({ status: "suspended" });
    expect((await call<{ items: { id: string }[] }>(null, "listPublicProducts", {})).items.map((i) => i.id)).not.toContain(id2);
    await db().collection(COLLECTIONS.dealerProfiles).doc(dealerB.dealerId).update({ status: "active" });
  });
});
