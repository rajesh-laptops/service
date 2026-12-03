/**
 * Security rules for dealer laptop sales: cross-dealer reads, client writes, listing photos.
 * Run with the Firestore + Storage emulators (npm run test:integration).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";
import { getBytes, ref, uploadBytes } from "firebase/storage";
import { afterAll, beforeAll, describe, it } from "vitest";

const root = resolve(__dirname, "../../..");
let env: RulesTestEnvironment;
const [fsHost, fsPort] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");
const [stHost, stPort] = (process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? "127.0.0.1:9199").split(":");

const ctx = {
  anon: () => env.unauthenticatedContext(),
  admin: () => env.authenticatedContext("admin1", { role: "admin", st: "active" }),
  dealerStaff: () => env.authenticatedContext("desk1", { role: "staff", st: "active", perms: ["dealers.view"] }),
  otherStaff: () => env.authenticatedContext("tech1", { role: "staff", st: "active", perms: ["services.view"] }),
  dealer1: () => env.authenticatedContext("dealerU1", { role: "dealer", st: "active", did: "D1" }),
  dealer2: () => env.authenticatedContext("dealerU2", { role: "dealer", st: "active", did: "D2" }),
  suspendedDealer1: () => env.authenticatedContext("dealerU1", { role: "dealer", st: "suspended", did: "D1" }),
  customer: () => env.authenticatedContext("cust1", { role: "customer", st: "active", cid: "C1" }),
};
const PUB = "PublicProductAAAAAAA";
const DRAFT = "DraftProductBBBBBBBBB";
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-lsc",
    firestore: { rules: readFileSync(resolve(root, "firebase/firestore.rules"), "utf8"), host: fsHost, port: Number(fsPort) },
    storage: { rules: readFileSync(resolve(root, "firebase/storage.rules"), "utf8"), host: stHost, port: Number(stPort) },
  });
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, `dealerProducts/${PUB}`), { dealerId: "D1", isPublic: true, approvalStatus: "APPROVED" });
    await setDoc(doc(db, `dealerProducts/${PUB}/history/H1`), { action: "approved" });
    await setDoc(doc(db, `dealerProducts/${DRAFT}`), { dealerId: "D1", isPublic: false, approvalStatus: "DRAFT" });
    await setDoc(doc(db, "dealerProducts/D2PRODUCTCCCCCCCCCCC"), { dealerId: "D2", isPublic: false, approvalStatus: "PENDING_APPROVAL" });
    await setDoc(doc(db, "productEnquiries/E1"), { dealerId: "D1", customerPhone: "+919876500001" });
    await setDoc(doc(db, "productEnquiries/E1/history/H1"), { action: "received" });
    await setDoc(doc(db, "productEnquiries/E2"), { dealerId: "D2", customerPhone: "+919876500002" });
    await setDoc(doc(db, "productEvents/V1"), { productId: PUB, dealerId: "D1" });
    const st = c.storage();
    await uploadBytes(ref(st, `dealers/D1/products/${PUB}/a.png`), png, { contentType: "image/png" });
    await uploadBytes(ref(st, `dealers/D1/products/${DRAFT}/a.png`), png, { contentType: "image/png" });
  });
});

afterAll(async () => {
  await env?.cleanup();
});

describe("dealerProducts", () => {
  it("dealers read only their own listings (including history)", async () => {
    const d1 = ctx.dealer1().firestore();
    await assertSucceeds(getDoc(doc(d1, `dealerProducts/${DRAFT}`)));
    await assertSucceeds(getDocs(query(collection(d1, "dealerProducts"), where("dealerId", "==", "D1"))));
    await assertSucceeds(getDoc(doc(d1, `dealerProducts/${PUB}/history/H1`)));
    await assertFails(getDoc(doc(d1, "dealerProducts/D2PRODUCTCCCCCCCCCCC")));
    await assertFails(getDocs(collection(d1, "dealerProducts")));
    await assertFails(getDoc(doc(ctx.dealer2().firestore(), `dealerProducts/${PUB}/history/H1`)));
  });
  it("suspended dealers, customers, the public and unrelated staff read nothing", async () => {
    await assertFails(getDoc(doc(ctx.suspendedDealer1().firestore(), `dealerProducts/${DRAFT}`)));
    await assertFails(getDoc(doc(ctx.customer().firestore(), `dealerProducts/${PUB}`)));
    await assertFails(getDoc(doc(ctx.anon().firestore(), `dealerProducts/${PUB}`)));
    await assertFails(getDoc(doc(ctx.otherStaff().firestore(), `dealerProducts/${PUB}`)));
  });
  it("staff with dealers.view and admins can read every listing", async () => {
    await assertSucceeds(getDocs(collection(ctx.dealerStaff().firestore(), "dealerProducts")));
    await assertSucceeds(getDocs(collection(ctx.admin().firestore(), "dealerProducts")));
  });
  it("nobody can write listings from a client — not even to approve their own", async () => {
    await assertFails(updateDoc(doc(ctx.dealer1().firestore(), `dealerProducts/${DRAFT}`), { approvalStatus: "APPROVED", isPublic: true }));
    await assertFails(setDoc(doc(ctx.dealer1().firestore(), "dealerProducts/NEWPRODUCTDDDDDDDDDD"), { dealerId: "D1", isPublic: true }));
    await assertFails(updateDoc(doc(ctx.admin().firestore(), `dealerProducts/${DRAFT}`), { approvalStatus: "APPROVED" }));
  });
});

describe("productEnquiries and productEvents", () => {
  it("customer contact details are visible only to the owning dealer and dealers.view staff", async () => {
    await assertSucceeds(getDoc(doc(ctx.dealer1().firestore(), "productEnquiries/E1")));
    await assertSucceeds(getDoc(doc(ctx.dealer1().firestore(), "productEnquiries/E1/history/H1")));
    await assertFails(getDoc(doc(ctx.dealer1().firestore(), "productEnquiries/E2")));
    await assertFails(getDoc(doc(ctx.dealer2().firestore(), "productEnquiries/E1/history/H1")));
    await assertFails(getDoc(doc(ctx.anon().firestore(), "productEnquiries/E1")));
    await assertFails(getDoc(doc(ctx.otherStaff().firestore(), "productEnquiries/E1")));
    await assertSucceeds(getDoc(doc(ctx.dealerStaff().firestore(), "productEnquiries/E2")));
  });
  it("enquiries cannot be created or edited by clients", async () => {
    await assertFails(setDoc(doc(ctx.anon().firestore(), "productEnquiries/X"), { dealerId: "D1" }));
    await assertFails(updateDoc(doc(ctx.dealer1().firestore(), "productEnquiries/E1"), { status: "CONVERTED" }));
  });
  it("analytics events are server-only", async () => {
    await assertFails(getDoc(doc(ctx.admin().firestore(), "productEvents/V1")));
    await assertFails(setDoc(doc(ctx.anon().firestore(), "productEvents/V2"), { productId: PUB }));
  });
});

describe("listing photos (Storage)", () => {
  it("the owning dealer uploads JPEG/PNG/WebP ≤ 5 MB into their own listing folder only", async () => {
    const st = ctx.dealer1().storage();
    await assertSucceeds(uploadBytes(ref(st, `dealers/D1/products/${DRAFT}/b.png`), png, { contentType: "image/png" }));
    await assertFails(uploadBytes(ref(st, `dealers/D1/products/${DRAFT}/c.gif`), png, { contentType: "image/gif" }));
    await assertFails(uploadBytes(ref(st, `dealers/D1/products/${DRAFT}/big.jpg`), new Uint8Array(5 * 1024 * 1024 + 1), { contentType: "image/jpeg" }));
    await assertFails(uploadBytes(ref(ctx.dealer2().storage(), `dealers/D1/products/${DRAFT}/x.png`), png, { contentType: "image/png" }));
    await assertFails(uploadBytes(ref(st, `dealers/D1/products/${DRAFT}/a.png`), png, { contentType: "image/png" })); // no overwrite
  });
  it("photos of a public listing are world-readable; drafts stay private", async () => {
    await assertSucceeds(getBytes(ref(ctx.anon().storage(), `dealers/D1/products/${PUB}/a.png`)));
    await assertFails(getBytes(ref(ctx.anon().storage(), `dealers/D1/products/${DRAFT}/a.png`)));
    await assertFails(getBytes(ref(ctx.dealer2().storage(), `dealers/D1/products/${DRAFT}/a.png`)));
    await assertSucceeds(getBytes(ref(ctx.dealer1().storage(), `dealers/D1/products/${DRAFT}/a.png`)));
    await assertSucceeds(getBytes(ref(ctx.dealerStaff().storage(), `dealers/D1/products/${DRAFT}/a.png`)));
  });
});
