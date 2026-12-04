import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, getDocs, collection, query, where, setDoc, updateDoc, deleteDoc } from "firebase/firestore";
import { afterAll, beforeAll, describe, it } from "vitest";

const root = resolve(__dirname, "../../..");
let env: RulesTestEnvironment;

const [fsHost, fsPort] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");

const STAFF_PERMS = ["services.view", "dashboard.view", "bookings.view"];

/**
 * Auth contexts intentionally include forged/stale custom claims in negative tests
 * to verify that Firestore rules enforce LIVE `/users/{uid}` and `/dealerProfiles/{id}`
 * documents rather than trusting stale claims.
 */
const ctx = {
  anon: () => env.unauthenticatedContext(),
  admin: () => env.authenticatedContext("admin1", { role: "admin", st: "active" }),
  staff: () => env.authenticatedContext("tech1", { role: "staff", st: "active", perms: STAFF_PERMS }),
  otherStaff: () => env.authenticatedContext("tech2", { role: "staff", st: "active", perms: STAFF_PERMS }),
  suspended: () => env.authenticatedContext("techSuspended", { role: "staff", st: "active", perms: STAFF_PERMS }),
  deletedStaff: () => env.authenticatedContext("techDeleted", { role: "staff", st: "active", perms: STAFF_PERMS }),
  custA: () => env.authenticatedContext("custA", { role: "customer", st: "active", cid: "C1" }),
  custB: () => env.authenticatedContext("custB", { role: "customer", st: "active", cid: "C2" }),
  dealer1: () => env.authenticatedContext("dealerU1", { role: "dealer", st: "active", did: "D1" }),
  dealer2: () => env.authenticatedContext("dealerU2", { role: "dealer", st: "active", did: "D2" }),
  dealerRestricted: () => env.authenticatedContext("dealerU3", { role: "dealer", st: "active", did: "D3" }),
  dealerSuspendedProfile: () => env.authenticatedContext("dealerU4", { role: "dealer", st: "active", did: "D4" }),
  dealerEmptyPerms: () => env.authenticatedContext("dealerU5", { role: "dealer", st: "active", did: "D5" }),
  forgedAdminNoDoc: () => env.authenticatedContext("hacker", { role: "admin", st: "active" }),
};

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-lsc",
    firestore: { rules: readFileSync(resolve(root, "firebase/firestore.rules"), "utf8"), host: fsHost, port: Number(fsPort) },
  });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();

    // Trusted live user documents
    await setDoc(doc(db, "users/admin1"), { uid: "admin1", role: "admin", status: "active", permissions: [], deletedAt: null });
    await setDoc(doc(db, "users/tech1"), { uid: "tech1", role: "staff", status: "active", permissions: STAFF_PERMS, deletedAt: null });
    await setDoc(doc(db, "users/tech2"), { uid: "tech2", role: "staff", status: "active", permissions: STAFF_PERMS, deletedAt: null });
    await setDoc(doc(db, "users/techSuspended"), { uid: "techSuspended", role: "staff", status: "suspended", permissions: STAFF_PERMS, deletedAt: null });
    await setDoc(doc(db, "users/techDeleted"), { uid: "techDeleted", role: "staff", status: "active", permissions: STAFF_PERMS, deletedAt: new Date() });
    await setDoc(doc(db, "users/custA"), { uid: "custA", role: "customer", status: "active", customerId: "C1", permissions: [], deletedAt: null });
    await setDoc(doc(db, "users/custB"), { uid: "custB", role: "customer", status: "active", customerId: "C2", permissions: [], deletedAt: null });
    await setDoc(doc(db, "users/dealerU1"), { uid: "dealerU1", role: "dealer", status: "active", dealerId: "D1", permissions: [], deletedAt: null });
    await setDoc(doc(db, "users/dealerU2"), { uid: "dealerU2", role: "dealer", status: "active", dealerId: "D2", permissions: [], deletedAt: null });
    await setDoc(doc(db, "users/dealerU3"), { uid: "dealerU3", role: "dealer", status: "active", dealerId: "D3", permissions: [], deletedAt: null });
    await setDoc(doc(db, "users/dealerU4"), { uid: "dealerU4", role: "dealer", status: "active", dealerId: "D4", permissions: [], deletedAt: null });
    await setDoc(doc(db, "users/dealerU5"), { uid: "dealerU5", role: "dealer", status: "active", dealerId: "D5", permissions: [], deletedAt: null });

    // Dealer profiles (active, restricted permissions, suspended, explicit empty permissions)
    await setDoc(doc(db, "dealerProfiles/D1"), {
      id: "D1",
      status: "active",
      dealerPermissions: ["dealer.submissions.create", "dealer.orders.create", "dealer.catalogue.view", "dealer.inventory.view", "dealer.invoices.view"],
    });
    await setDoc(doc(db, "dealerProfiles/D2"), { id: "D2", status: "active" });
    await setDoc(doc(db, "dealerProfiles/D3"), { id: "D3", status: "active", dealerPermissions: ["dealer.submissions.create"] });
    await setDoc(doc(db, "dealerProfiles/D4"), { id: "D4", status: "suspended" });
    await setDoc(doc(db, "dealerProfiles/D5"), { id: "D5", status: "active", dealerPermissions: [] });

    // Business documents & subcollections
    await setDoc(doc(db, "bookings/B1"), { customerId: "C1", status: "NEW" });
    await setDoc(doc(db, "bookings/B1/events/E1"), { internal: false, message: "Booking received" });
    await setDoc(doc(db, "bookings/B1/events/E2"), { internal: true, message: "Internal" });
    await setDoc(doc(db, "bookings/B1/internalNotes/BN1"), { note: "Front desk note" });
    await setDoc(doc(db, "bookings/B2"), { customerId: "C2", status: "NEW" });

    await setDoc(doc(db, "serviceJobs/S1"), { customerId: "C1", dealerId: null, assignedTechnicianId: "tech1", status: "REPAIR_IN_PROGRESS" });
    await setDoc(doc(db, "serviceJobs/S1/timeline/T1"), { customerId: "C1", dealerId: null, visibility: "customer", message: "Repair started" });
    await setDoc(doc(db, "serviceJobs/S1/timeline/T2"), { customerId: "C1", dealerId: null, visibility: "internal", message: "Board short" });
    await setDoc(doc(db, "serviceJobs/S1/internalNotes/N1"), { note: "Bench note" });
    await setDoc(doc(db, "serviceJobs/S1/tests/QC1"), { result: "passed" });
    await setDoc(doc(db, "serviceJobs/S1/partRequests/PR1"), { item: "DC Jack" });

    await setDoc(doc(db, "serviceJobs/S2"), { customerId: "C9", dealerId: "D1", assignedTechnicianId: "tech2", status: "DIAGNOSIS_PENDING", dealerPricePaise: 150000 });
    await setDoc(doc(db, "serviceJobs/S2/timeline/T1"), { customerId: "C9", dealerId: "D1", visibility: "customer", message: "Dealer job received" });
    await setDoc(doc(db, "serviceJobs/S2/timeline/T2"), { customerId: "C9", dealerId: "D1", visibility: "internal", message: "Internal cost note" });

    await setDoc(doc(db, "diagnoses/G1"), { serviceId: "S1", customerId: "C1", rootCause: "x" });
    await setDoc(doc(db, "estimates/X1"), { serviceId: "S1", customerId: "C1", dealerId: null, totalPaise: 100 });
    await setDoc(doc(db, "estimates/X2"), { serviceId: "S2", customerId: "C9", dealerId: "D1", totalPaise: 200 });
    await setDoc(doc(db, "payments/P1"), { serviceId: "S1", customerId: "C1", dealerId: null, amountPaise: 100 });
    await setDoc(doc(db, "invoices/INV1"), { serviceId: "S2", customerId: "C9", dealerId: "D1", totalPaise: 200 });
    await setDoc(doc(db, "invoices/INV3"), { serviceId: "S3", customerId: "C9", dealerId: "D3", totalPaise: 300 });
    await setDoc(doc(db, "invoices/INV5"), { serviceId: "S5", customerId: "C9", dealerId: "D5", totalPaise: 500 });
    await setDoc(doc(db, "expenses/EX1"), { title: "Solder flux", amountPaise: 5000 });

    await setDoc(doc(db, "customerProfiles/C1"), { name: "A" });
    await setDoc(doc(db, "customerProfiles/C2"), { name: "B" });
    await setDoc(doc(db, "dealerSubmissions/DS1"), { dealerId: "D1" });
    await setDoc(doc(db, "dealerSubmissions/DS1/events/EV1"), { to: "SUBMITTED" });
    await setDoc(doc(db, "dealerSubmissions/DS2"), { dealerId: "D2" });
    await setDoc(doc(db, "dealerSubmissions/DS4"), { dealerId: "D4" });
    await setDoc(doc(db, "dealerTransactions/L1"), { dealerId: "D1", amountPaise: 100 });
    await setDoc(doc(db, "dealerOrders/DO1"), { dealerId: "D1", status: "REQUESTED" });
    await setDoc(doc(db, "dealerOrders/DO2"), { dealerId: "D2", status: "REQUESTED" });

    await setDoc(doc(db, "inventoryItems/IT1"), { name: "Cable", active: true, purchaseCostPaise: 600 });
    await setDoc(doc(db, "inventoryItems/IT2"), { name: "Hidden part", active: false, purchaseCostPaise: 600 });
    await setDoc(doc(db, "refurbishedListings/RL1"), { title: "ThinkPad", status: "available" });
    await setDoc(doc(db, "refurbishedListings/RL2"), { title: "Draft laptop", status: "hidden" });
    await setDoc(doc(db, "mediaItems/M1"), { title: "Repair bench", active: true });
    await setDoc(doc(db, "mediaItems/M2"), { title: "Unpublished", active: false });

    await setDoc(doc(db, "auditLogs/A1"), { action: "x" });
    await setDoc(doc(db, "notifications/NA"), { recipientUid: "custA", recipientRole: null });
    await setDoc(doc(db, "notifications/NADM"), { recipientUid: null, recipientRole: "admin" });

    // Server-only security & infrastructure collections
    await setDoc(doc(db, "invitations/I1"), { tokenHash: "I1", role: "staff", status: "pending" });
    await setDoc(doc(db, "estimateApprovalTokens/EAT1"), { tokenHash: "EAT1", serviceId: "S1" });
    await setDoc(doc(db, "system/bootstrapLock"), { completedAt: new Date() });
    await setDoc(doc(db, "idCounters/service-2026"), { value: 1 });
    await setDoc(doc(db, "idempotencyKeys/K1"), { ok: true });
    await setDoc(doc(db, "rateLimits/R1"), { count: 1 });
    await setDoc(doc(db, "unmatchedCollection/U1"), { secret: true });
  });
});

afterAll(async () => {
  await env?.cleanup();
});

describe("Firestore: unauthenticated, forged claims, and server-only denial", () => {
  it("anonymous users cannot read protected data or unmatched collections", async () => {
    const db = ctx.anon().firestore();
    await assertFails(getDoc(doc(db, "bookings/B1")));
    await assertFails(getDoc(doc(db, "serviceJobs/S1")));
    await assertFails(getDoc(doc(db, "customerProfiles/C1")));
    await assertFails(getDocs(collection(db, "payments")));
    await assertFails(getDoc(doc(db, "mediaItems/M2")));
    await assertSucceeds(getDoc(doc(db, "mediaItems/M1")));
    await assertFails(getDoc(doc(db, "unmatchedCollection/U1")));
  });

  it("forged admin custom claims without a live active /users/{uid} doc grant nothing", async () => {
    const db = ctx.forgedAdminNoDoc().firestore();
    await assertFails(getDoc(doc(db, "auditLogs/A1")));
    await assertFails(getDoc(doc(db, "serviceJobs/S1")));
    await assertFails(getDoc(doc(db, "users/admin1")));
  });

  it("server-only collections are closed even to verified active admins", async () => {
    const db = ctx.admin().firestore();
    await assertFails(getDoc(doc(db, "invitations/I1")));
    await assertFails(getDoc(doc(db, "estimateApprovalTokens/EAT1")));
    await assertFails(getDoc(doc(db, "system/bootstrapLock")));
    await assertFails(getDoc(doc(db, "idCounters/service-2026")));
    await assertFails(getDoc(doc(db, "idempotencyKeys/K1")));
    await assertFails(getDoc(doc(db, "rateLimits/R1")));
    await assertFails(getDoc(doc(db, "unmatchedCollection/U1")));
  });
});

describe("Firestore: every client write is denied & auditLogs are immutable", () => {
  it("admin cannot write directly to jobs, finance, invitations, or auditLogs", async () => {
    const db = ctx.admin().firestore();
    await assertFails(setDoc(doc(db, "serviceJobs/S9"), { status: "DELIVERED" }));
    await assertFails(updateDoc(doc(db, "serviceJobs/S1"), { status: "DELIVERED" }));
    await assertFails(updateDoc(doc(db, "payments/P1"), { amountPaise: 1 }));
    await assertFails(updateDoc(doc(db, "invoices/INV1"), { totalPaise: 0 }));
    await assertFails(setDoc(doc(db, "expenses/EX2"), { amountPaise: 1 }));
    await assertFails(setDoc(doc(db, "invitations/I2"), { role: "admin" }));
    await assertFails(setDoc(doc(db, "auditLogs/A2"), { action: "tamper" }));
    await assertFails(updateDoc(doc(db, "auditLogs/A1"), { action: "tamper" }));
    await assertFails(deleteDoc(doc(db, "auditLogs/A1")));
  });

  it("staff, dealers, and customers cannot escalate roles or modify records", async () => {
    await assertFails(updateDoc(doc(ctx.custA().firestore(), "users/custA"), { role: "admin" }));
    await assertFails(updateDoc(doc(ctx.dealer1().firestore(), "users/dealerU1"), { role: "admin", dealerId: "D2" }));
    await assertFails(updateDoc(doc(ctx.dealer1().firestore(), "dealerProfiles/D1"), { discountBps: 9900 }));
    await assertFails(updateDoc(doc(ctx.staff().firestore(), "dealerTransactions/L1"), { amountPaise: 0 }));
  });
});

describe("Firestore: customer isolation", () => {
  it("reads own booking and public booking history only", async () => {
    const db = ctx.custA().firestore();
    await assertSucceeds(getDoc(doc(db, "bookings/B1")));
    await assertSucceeds(getDoc(doc(db, "bookings/B1/events/E1")));
    await assertFails(getDoc(doc(db, "bookings/B1/events/E2")));
    await assertFails(getDoc(doc(db, "bookings/B1/internalNotes/BN1")));
    await assertFails(getDoc(doc(db, "bookings/B2")));
    await assertSucceeds(getDocs(query(collection(db, "bookings"), where("customerId", "==", "C1"))));
    await assertFails(getDocs(collection(db, "bookings")));
  });

  it("sees own job and customer-visible timeline, never internal data or dealer jobs", async () => {
    const db = ctx.custA().firestore();
    await assertSucceeds(getDoc(doc(db, "serviceJobs/S1")));
    await assertSucceeds(getDoc(doc(db, "serviceJobs/S1/timeline/T1")));
    await assertFails(getDoc(doc(db, "serviceJobs/S1/timeline/T2")));
    await assertFails(getDoc(doc(db, "serviceJobs/S1/internalNotes/N1")));
    await assertFails(getDoc(doc(db, "serviceJobs/S1/tests/QC1")));
    await assertFails(getDoc(doc(db, "diagnoses/G1")));
    await assertFails(getDoc(doc(db, "inventoryItems/IT1")));
    await assertSucceeds(getDoc(doc(db, "estimates/X1")));
    await assertSucceeds(getDoc(doc(db, "payments/P1")));
    await assertFails(getDoc(doc(db, "serviceJobs/S2")));
  });

  it("cannot see another customer's data; notifications stay private", async () => {
    const db = ctx.custB().firestore();
    await assertFails(getDoc(doc(db, "serviceJobs/S1")));
    await assertFails(getDoc(doc(db, "estimates/X1")));
    await assertFails(getDoc(doc(db, "customerProfiles/C1")));
    await assertSucceeds(getDoc(doc(ctx.custA().firestore(), "notifications/NA")));
    await assertFails(getDoc(doc(ctx.custB().firestore(), "notifications/NA")));
    await assertFails(getDoc(doc(ctx.custA().firestore(), "notifications/NADM")));
    await assertSucceeds(getDoc(doc(ctx.admin().firestore(), "notifications/NADM")));
  });
});

describe("Firestore: dealer isolation, permissions, and suspension", () => {
  it("dealers read only their own submissions, subcollection events, orders, jobs, estimates, and ledger", async () => {
    const db = ctx.dealer1().firestore();
    await assertSucceeds(getDoc(doc(db, "dealerProfiles/D1")));
    await assertFails(getDoc(doc(db, "dealerProfiles/D2")));
    await assertSucceeds(getDoc(doc(db, "dealerSubmissions/DS1")));
    await assertSucceeds(getDoc(doc(db, "dealerSubmissions/DS1/events/EV1")));
    await assertFails(getDoc(doc(db, "dealerSubmissions/DS2")));
    await assertSucceeds(getDoc(doc(db, "dealerOrders/DO1")));
    await assertFails(getDoc(doc(db, "dealerOrders/DO2")));
    await assertSucceeds(getDoc(doc(db, "serviceJobs/S2")));
    await assertSucceeds(getDoc(doc(db, "serviceJobs/S2/timeline/T1")));
    await assertFails(getDoc(doc(db, "serviceJobs/S2/timeline/T2")));
    await assertFails(getDoc(doc(db, "serviceJobs/S1")));
    await assertSucceeds(getDoc(doc(db, "estimates/X2")));
    await assertFails(getDoc(doc(db, "estimates/X1")));
    await assertSucceeds(getDoc(doc(db, "dealerTransactions/L1")));
    const db2 = ctx.dealer2().firestore();
    await assertFails(getDoc(doc(db2, "dealerProfiles/D1")));
    await assertFails(getDoc(doc(db2, "dealerSubmissions/DS1")));
    await assertFails(getDoc(doc(db2, "dealerSubmissions/DS1/events/EV1")));
    await assertFails(getDoc(doc(db2, "dealerOrders/DO1")));
    await assertFails(getDoc(doc(db2, "serviceJobs/S2")));
    await assertFails(getDoc(doc(db2, "serviceJobs/S2/timeline/T1")));
    await assertFails(getDoc(doc(db2, "estimates/X2")));
    await assertFails(getDoc(doc(db2, "invoices/INV1")));
    await assertFails(getDoc(doc(db2, "dealerTransactions/L1")));
    await assertFails(getDocs(collection(db2, "dealerSubmissions")));
  });

  it("enforces admin-assigned dealerPermissions on catalogue, inventory, and invoices (including explicit empty [])", async () => {
    const full = ctx.dealer1().firestore();
    await assertSucceeds(getDoc(doc(full, "inventoryItems/IT1")));
    await assertFails(getDoc(doc(full, "inventoryItems/IT2"))); // inactive item hidden
    await assertSucceeds(getDoc(doc(full, "refurbishedListings/RL1")));
    await assertFails(getDoc(doc(full, "refurbishedListings/RL2"))); // hidden listing denied
    await assertSucceeds(getDoc(doc(full, "invoices/INV1")));

    const restricted = ctx.dealerRestricted().firestore();
    await assertFails(getDoc(doc(restricted, "inventoryItems/IT1")));
    await assertFails(getDoc(doc(restricted, "refurbishedListings/RL1")));
    await assertFails(getDoc(doc(restricted, "invoices/INV3")));

    const emptyPerms = ctx.dealerEmptyPerms().firestore();
    await assertFails(getDoc(doc(emptyPerms, "inventoryItems/IT1")));
    await assertFails(getDoc(doc(emptyPerms, "refurbishedListings/RL1")));
    await assertFails(getDoc(doc(emptyPerms, "invoices/INV5")));
  });

  it("suspended dealer profile loses all dealer read access immediately", async () => {
    const db = ctx.dealerSuspendedProfile().firestore();
    await assertFails(getDoc(doc(db, "dealerProfiles/D4")));
    await assertFails(getDoc(doc(db, "dealerSubmissions/DS4")));
    await assertFails(getDoc(doc(db, "inventoryItems/IT1")));
  });
});

describe("Firestore: staff scope, permissions, suspension, and soft deletion", () => {
  it("assigned technician reads their job, nested subcollections, and diagnosis", async () => {
    const db = ctx.staff().firestore();
    await assertSucceeds(getDoc(doc(db, "serviceJobs/S1")));
    await assertSucceeds(getDoc(doc(db, "serviceJobs/S1/internalNotes/N1")));
    await assertSucceeds(getDoc(doc(db, "serviceJobs/S1/timeline/T2")));
    await assertSucceeds(getDoc(doc(db, "serviceJobs/S1/tests/QC1")));
    await assertSucceeds(getDoc(doc(db, "serviceJobs/S1/partRequests/PR1")));
    await assertSucceeds(getDoc(doc(db, "diagnoses/G1")));
  });

  it("unassigned staff without services.viewAll cannot read another technician's job", async () => {
    const db = ctx.otherStaff().firestore();
    await assertFails(getDoc(doc(db, "serviceJobs/S1")));
    await assertFails(getDoc(doc(db, "serviceJobs/S1/internalNotes/N1")));
  });

  it("staff without the permission cannot read finance, audit, expenses, or inventory", async () => {
    const db = ctx.staff().firestore();
    await assertFails(getDoc(doc(db, "payments/P1")));
    await assertFails(getDoc(doc(db, "expenses/EX1")));
    await assertFails(getDoc(doc(db, "auditLogs/A1")));
    await assertFails(getDoc(doc(db, "inventoryItems/IT1")));
    await assertSucceeds(getDoc(doc(ctx.admin().firestore(), "auditLogs/A1")));
  });

  it("suspended or soft-deleted staff lose all read access even with stale active claims", async () => {
    const suspendedDb = ctx.suspended().firestore();
    await assertFails(getDoc(doc(suspendedDb, "serviceJobs/S1")));
    await assertFails(getDoc(doc(suspendedDb, "bookings/B1")));

    const deletedDb = ctx.deletedStaff().firestore();
    await assertFails(getDoc(doc(deletedDb, "serviceJobs/S1")));
    await assertFails(getDoc(doc(deletedDb, "bookings/B1")));
  });
});
