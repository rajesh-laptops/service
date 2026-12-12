/**
 * Payment history on invoices, customer search, refurbished publish/hide and QR access, run through
 * the real command gateway against an in-memory Firestore. Only sign-in and Storage are stubbed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "../setup/fake-firestore";

type TestCaller = { uid: string; role: "admin" | "staff"; displayName: string; permissions: string[]; status: "active" };
const h = vi.hoisted(() => ({
  db: null as unknown as FakeDb,
  caller: null as unknown as TestCaller,
  uploads: [] as { folder: string; filename: string; bytes: number }[],
  uploadFails: false,
}));
vi.mock("../../../../packages/server/src/firebase", async (orig) => ({ ...(await orig<object>()), db: () => h.db, isAdminConfigured: () => true }));
vi.mock("../../../../packages/server/src/modules/users", async (orig) => ({
  ...(await orig<object>()),
  verifyIdTokenStrict: async () => ({ uid: h.caller.uid }),
  loadCaller: async () => ({ ...h.caller }),
}));
vi.mock("../../../../packages/server/src/media-storage", async (orig) => ({
  ...(await orig<object>()),
  uploadMediaObject: async (bytes: Buffer, o: { folder: string; filename: string }) => {
    if (h.uploadFails) throw new Error("storage down");
    h.uploads.push({ folder: o.folder, filename: o.filename, bytes: bytes.length });
    return { key: `${o.folder}/${o.filename}`, url: `/api/media/${o.folder}/${o.filename}` };
  },
}));

import { executeCommand, getPublicDigitalProfile } from "@lsc/server";

const NAME = "TEST – Claude – delete me";
const ADMIN: TestCaller = { uid: "admin1", role: "admin", displayName: NAME, permissions: [], status: "active" };
const STAFF_INV: TestCaller = { uid: "staff1", role: "staff", displayName: `${NAME} staff`, permissions: ["invoices.create", "sales.create"], status: "active" };
const STAFF_NONE: TestCaller = { uid: "staff2", role: "staff", displayName: `${NAME} staff2`, permissions: ["services.view"], status: "active" };

const run = <T = Record<string, unknown>>(command: string, input: unknown) =>
  executeCommand(command, input, { idToken: "t", requestId: "test", ip: "127.0.0.1", processNotifications: false }) as Promise<T>;
const as = (c: TestCaller) => { h.caller = c; };
let n = 0;
const rid = () => `test-req-${Date.now()}-${++n}-abcdefgh`;

const items = [{ productName: "Screen replacement", brand: "Dell", quantity: 1, unitPricePaise: 1_000_000 }]; // ₹10,000
const create = (over: Record<string, unknown> = {}) => run<{ invoiceId: string }>("createInvoice", { customerName: NAME, customerPhone: "9876543210", items, gstRateBps: 0, paymentStatus: "partial", paidPaise: 200_000, paymentMethod: "cash", clientRequestId: rid(), ...over });
const inv = (id: string) => h.db.all("productInvoices").find((d) => d.id === id)! as { paidPaise: number; balancePaise: number; paymentStatus: string; payments: { kind: string; amountPaise: number; paidAfterPaise: number; by: { uid: string } ; id: string }[] };

beforeEach(() => {
  h.db = new FakeDb();
  h.uploads = [];
  h.uploadFails = false;
  as(ADMIN);
});

describe("invoice payment history", () => {
  it("records the advance, then later payments, and keeps every entry with who took it", async () => {
    as(STAFF_INV);
    const { invoiceId } = await create();
    expect(inv(invoiceId)).toMatchObject({ paidPaise: 200_000, balancePaise: 800_000, paymentStatus: "partial" });
    expect(inv(invoiceId).payments).toHaveLength(1);
    expect(inv(invoiceId).payments[0]).toMatchObject({ kind: "advance", amountPaise: 200_000, paidAfterPaise: 200_000, by: { uid: "staff1" } });

    await run("recordInvoicePayment", { invoiceId, amountPaise: 300_000, paymentMethod: "upi", clientRequestId: rid() });
    expect(inv(invoiceId)).toMatchObject({ paidPaise: 500_000, balancePaise: 500_000, paymentStatus: "partial" });

    as(ADMIN);
    const final = await run<{ paymentStatus: string; balancePaise: number }>("recordInvoicePayment", { invoiceId, amountPaise: 500_000, paymentMethod: "cash", note: "Final payment at delivery", clientRequestId: rid() });
    expect(final).toMatchObject({ paymentStatus: "paid", balancePaise: 0 });
    const d = inv(invoiceId);
    // Remaining balance = total − all payments received.
    expect(d.balancePaise).toBe(1_000_000 - d.payments.reduce((s, p) => s + p.amountPaise, 0));
    expect(d.payments.map((p) => [p.kind, p.amountPaise, p.by.uid])).toEqual([["advance", 200_000, "staff1"], ["payment", 300_000, "staff1"], ["payment", 500_000, "admin1"]]);
    expect(h.db.all("auditLogs").filter((a) => a.action === "invoice.payment.add")).toHaveLength(2);
  });

  it("a retried payment (same request id) is not added twice, and over-payment is refused", async () => {
    const { invoiceId } = await create();
    const req = rid();
    await run("recordInvoicePayment", { invoiceId, amountPaise: 100_000, paymentMethod: "cash", clientRequestId: req });
    const again = await run<{ duplicate: boolean }>("recordInvoicePayment", { invoiceId, amountPaise: 100_000, paymentMethod: "cash", clientRequestId: req });
    expect(again.duplicate).toBe(true);
    expect(inv(invoiceId).paidPaise).toBe(300_000);
    await expect(run("recordInvoicePayment", { invoiceId, amountPaise: 800_000, paymentMethod: "cash", clientRequestId: rid() })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(run("recordInvoicePayment", { invoiceId, amountPaise: -5, paymentMethod: "cash", clientRequestId: rid() })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(inv(invoiceId).paidPaise).toBe(300_000);
  });

  it("an admin correction is added as a new entry; earlier entries are never changed", async () => {
    const { invoiceId } = await create();
    const before = JSON.stringify(inv(invoiceId).payments);
    await run("updateInvoicePayment", { invoiceId, paymentStatus: "partial", paidPaise: 150_000, paymentMethod: "cash" });
    const after = inv(invoiceId).payments;
    expect(JSON.stringify(after.slice(0, 1))).toBe(before.slice(0, before.length));
    expect(after.at(-1)).toMatchObject({ kind: "correction", amountPaise: -50_000, paidAfterPaise: 150_000 });
    // Staff can never reduce the amount received.
    as(STAFF_INV);
    await expect(run("updateInvoicePayment", { invoiceId, paymentStatus: "unpaid" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("staff without invoice permission cannot take payments; cancelled invoices are locked", async () => {
    const { invoiceId } = await create();
    as(STAFF_NONE);
    await expect(run("recordInvoicePayment", { invoiceId, amountPaise: 100_000, paymentMethod: "cash", clientRequestId: rid() })).rejects.toMatchObject({ code: "FORBIDDEN" });
    as(ADMIN);
    await run("cancelInvoice", { invoiceId, reason: "Test cancel" });
    await expect(run("recordInvoicePayment", { invoiceId, amountPaise: 100_000, paymentMethod: "cash", clientRequestId: rid() })).rejects.toMatchObject({ code: "BUSINESS_RULE" });
  });

  it("old invoices without history show their received amount as one 'earlier' line in the list", async () => {
    const { invoiceId } = await create();
    await h.db.doc(`productInvoices/${invoiceId}`).update({ payments: [] });
    const list = await run<{ invoices: { id: string; payments: { kind: string; amountPaise: number }[] }[] }>("listInvoices", {});
    expect(list.invoices.find((r) => r.id === invoiceId)!.payments).toEqual([expect.objectContaining({ kind: "earlier", amountPaise: 200_000 })]);
  });
});

describe("customer search before a new order", () => {
  beforeEach(async () => {
    await h.db.doc("customerProfiles/c1").set({ id: "c1", code: "CUS-1001", name: "Ravi Kumar", phone: "+919876543210", stats: { services: 2, bookings: 0, totalPaidPaise: 0 } });
    await h.db.doc("customerProfiles/c2").set({ id: "c2", code: "CUS-1002", name: "Sita Devi", phone: "+919123456789", stats: { services: 0, bookings: 0, totalPaidPaise: 0 } });
    await h.db.doc("serviceJobs/j1").set({ customerId: "c1", repairId: "RLR-101", code: "SRV-1", laptop: { brand: "HP", model: "Pavilion" }, status: "DELIVERED" });
  });
  const search = (q: string) => run<{ customers: { id: string }[] }>("searchCustomers", { q }).then((r) => r.customers.map((c) => c.id));

  it("finds customers by name, start of mobile number and customer ID", async () => {
    expect(await search("ravi")).toEqual(["c1"]);
    expect(await search("98765")).toEqual(["c1"]);
    expect(await search("+91 91234")).toEqual(["c2"]);
    expect(await search("cus-1002")).toEqual(["c2"]);
    expect(await search("nobody")).toEqual([]);
  });

  it("shows the customer's earlier repairs, and only to staff who can register repairs or invoices", async () => {
    const h1 = await run<{ repairs: { repairId: string }[] }>("getCustomerHistory", { customerId: "c1" });
    expect(h1.repairs.map((r) => r.repairId)).toEqual(["RLR-101"]);
    as(STAFF_NONE);
    await expect(run("searchCustomers", { q: "ravi" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    as(STAFF_INV);
    expect(await search("ravi")).toEqual(["c1"]);
  });
});

describe("refurbished publish / hide", () => {
  it("hides and re-publishes a listing; the public list follows", async () => {
    const { listingId } = await run<{ listingId: string }>("upsertRefurbishedListing", { title: `${NAME} T480`, brand: "Lenovo", model: "T480", grade: "A", status: "available", pricePaise: 2_000_000, warrantyMonths: 3, images: [] });
    const pub = async () => (await run<{ id: string }[]>("listPublicRefurbished", {})).map((x) => x.id);
    expect(await pub()).toEqual([listingId]);
    await run("setRefurbishedPublished", { listingId, published: false });
    expect(await pub()).toEqual([]);
    await run("setRefurbishedPublished", { listingId, published: true });
    expect(await pub()).toEqual([listingId]);
    as(STAFF_NONE);
    await expect(run("setRefurbishedPublished", { listingId, published: false })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("QR and digital profiles: business only", () => {
  it("staff cannot use digital profile or QR commands, and staff/dealer profiles are not shown publicly", async () => {
    as(STAFF_INV);
    await expect(run("getMyDigitalProfile", {})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(run("listMyQrDesigns", {})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await h.db.doc("digitalProfiles/old-staff").set({ published: true, displayName: NAME, role: "staff" });
    await h.db.doc("digitalProfiles/rajesh").set({ published: true, displayName: NAME, role: "admin" });
    expect(await getPublicDigitalProfile("old-staff")).toBeNull();
    expect((await getPublicDigitalProfile("rajesh"))?.displayName).toBe(NAME);
  });
});
