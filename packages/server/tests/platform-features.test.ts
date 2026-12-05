/**
 * Staff money entries, website feedback moderation and blog publishing — against the emulators.
 * Run: npm run test:integration
 */
import { COLLECTIONS } from "@lsc/constants";
import { beforeAll, describe, expect, it } from "vitest";
import { bootstrapFirstAdmin, db, getPublishedPost, listApprovedCustomerReviews, listPublishedPosts } from "../src/index";
import { call, expectError, installFakeWhatsApp, resetEmulators, rid, signInWithPassword } from "./helpers";

let admin: string;
let tech: string;
let techUid: string;
let otherTech: string;
let jobId: string;

async function staffAccount(email: string, perms: string[]) {
  const res = await call<{ uid: string; invitePath: string }>(admin, "createManagedUser", { role: "staff", displayName: email.split("@")[0], email, phone: `91234${Math.floor(10000 + Math.random() * 89999)}`, designation: "technician", permissions: perms });
  await call(null, "completeInvitation", { token: res.invitePath.split("/").pop(), password: "Staff-pass-2026" });
  return { uid: res.uid, token: await signInWithPassword(email, "Staff-pass-2026") };
}

beforeAll(async () => {
  await resetEmulators();
  installFakeWhatsApp();
  await bootstrapFirstAdmin({ email: "owner@platform.test", password: "Owner-pass-2026", displayName: "Owner" });
  admin = await signInWithPassword("owner@platform.test", "Owner-pass-2026");
  const a = await staffAccount("tech1@platform.test", ["services.view", "services.update"]);
  tech = a.token;
  techUid = a.uid;
  otherTech = (await staffAccount("tech2@platform.test", ["services.view", "services.update"])).token;
  const walkIn = await call<{ serviceId: string }>(admin, "createWalkInService", {
    customer: { name: "Kiran", phone: "9876512345", preferredLocale: "en", whatsappConsent: false },
    laptop: { brand: "Dell", model: "Inspiron 15", serialNumber: "DL15X" },
    problemCategory: "display",
    problemDescription: "Screen flickers and goes black after a few minutes of use.",
    intake: { deviceCondition: "good", screenCondition: "damaged", bodyCondition: "minor_wear", keyboardCondition: "good", powerCondition: "powers_on", chargerReceived: true, customerReportedIssue: "Display flicker", photos: [], customerAcknowledged: true },
    assignedTechnicianId: techUid,
    clientRequestId: rid(),
  });
  jobId = walkIn.serviceId;
});

describe("staff money entries", () => {
  it("records against the technician's own repair, never someone else's", async () => {
    const res = await call<{ transactionId: string; status: string }>(tech, "recordStaffTransaction", { type: "RECEIVED_FROM_CUSTOMER", amountPaise: 150000, method: "cash", serviceId: jobId, clientRequestId: rid() });
    expect(res.status).toBe("PENDING");
    await expectError(call(otherTech, "recordStaffTransaction", { type: "RECEIVED_FROM_CUSTOMER", amountPaise: 1000, method: "cash", serviceId: jobId, clientRequestId: rid() }), "NOT_FOUND");
    const entry = (await db().collection(COLLECTIONS.staffTransactions).doc(res.transactionId).get()).data()!;
    expect(entry).toMatchObject({ staffUid: techUid, status: "PENDING", serviceId: jobId });
    // A staff entry never changes the repair's payment totals.
    const job = (await db().collection(COLLECTIONS.serviceJobs).doc(jobId).get()).data()!;
    expect(job.finance.netPaidPaise ?? 0).toBe(0);
  });

  it("only admins verify; decisions are final; reject needs a reason", async () => {
    const res = await call<{ transactionId: string }>(tech, "recordStaffTransaction", { type: "HANDED_TO_SHOP", amountPaise: 150000, method: "cash", clientRequestId: rid() });
    await expectError(call(tech, "reviewStaffTransaction", { transactionId: res.transactionId, decision: "verify" }), "FORBIDDEN");
    await expectError(call(admin, "reviewStaffTransaction", { transactionId: res.transactionId, decision: "reject" }), "VALIDATION_FAILED");
    await call(admin, "reviewStaffTransaction", { transactionId: res.transactionId, decision: "verify" });
    await expectError(call(admin, "reviewStaffTransaction", { transactionId: res.transactionId, decision: "reject", note: "changed my mind" }), "INVALID_TRANSITION");
  });

  it("is idempotent per request id", async () => {
    const input = { type: "HANDED_TO_SHOP", amountPaise: 5000, method: "upi", clientRequestId: rid() };
    const a = await call<{ transactionId: string }>(tech, "recordStaffTransaction", input);
    const b = await call<{ transactionId: string }>(tech, "recordStaffTransaction", input);
    expect(a.transactionId).toBe(b.transactionId);
  });
});

describe("website feedback and blog", () => {
  it("feedback stays hidden until approved", async () => {
    await call(null, "submitCustomerReview", { name: "Ravi", rating: 5, message: "Fixed my laptop the same day. Very honest.", clientRequestId: rid() });
    expect(await listApprovedCustomerReviews()).toHaveLength(0);
    const pending = await db().collection(COLLECTIONS.customerReviews).where("status", "==", "PENDING").get();
    await expectError(call(tech, "moderateCustomerReview", { reviewId: pending.docs[0]!.id, status: "APPROVED" }), "FORBIDDEN");
    await call(admin, "moderateCustomerReview", { reviewId: pending.docs[0]!.id, status: "APPROVED" });
    expect((await listApprovedCustomerReviews()).map((r) => r.name)).toEqual(["Ravi"]);
  });

  it("only published posts are public; slugs are unique", async () => {
    const post = { title: "Keep your laptop cool in summer", slug: "keep-laptop-cool", excerpt: "Simple habits that stop overheating and loud fans.", content: "Dust blocks the vents. ".repeat(10), category: "heating" };
    const { postId } = await call<{ postId: string }>(admin, "saveBlogPost", post);
    expect(await getPublishedPost("keep-laptop-cool")).toBeNull();
    await expectError(call(admin, "saveBlogPost", { ...post, title: "Another" }), "CONFLICT");
    await call(admin, "setBlogPostStatus", { postId, status: "PUBLISHED" });
    expect((await getPublishedPost("keep-laptop-cool"))?.title).toBe(post.title);
    expect(await listPublishedPosts()).toHaveLength(1);
    await expectError(call(tech, "deleteBlogPost", { postId }), "FORBIDDEN");
    await call(admin, "deleteBlogPost", { postId });
    expect(await getPublishedPost("keep-laptop-cool")).toBeNull();
  });
});
