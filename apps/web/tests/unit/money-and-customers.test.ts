/**
 * Money records (income, refunds, expenses, profit), order-balance WhatsApp amounts and shared
 * customer management, run through the real command gateway against an in-memory Firestore. Only sign-in and Storage are stubbed.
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

import { executeCommand } from "@lsc/server";

const NAME = "TEST – Claude – delete me";
const ADMIN: TestCaller = { uid: "admin1", role: "admin", displayName: NAME, permissions: [], status: "active" };
const STAFF_INV: TestCaller = { uid: "staff1", role: "staff", displayName: `${NAME} staff`, permissions: ["invoices.create", "sales.create"], status: "active" };
const STAFF_NONE: TestCaller = { uid: "staff2", role: "staff", displayName: `${NAME} staff2`, permissions: ["services.view"], status: "active" };

const run = <T = Record<string, unknown>>(command: string, input: unknown) =>
  executeCommand(command, input, { idToken: "t", requestId: "test", ip: "127.0.0.1", processNotifications: false }) as Promise<T>;
const as = (c: TestCaller) => { h.caller = c; };
let n = 0;
const rid = () => `test-req-${Date.now()}-${++n}-abcdefgh`;

const STAFF_PAY: TestCaller = { uid: "staff3", role: "staff", displayName: `${NAME} cashier`, permissions: ["invoices.create", "payments.create", "services.view", "services.create"], status: "active" };
const items = [{ productName: "Screen replacement", brand: "Dell", quantity: 1, unitPricePaise: 1_000_000 }]; // ₹10,000
const create = (over: Record<string, unknown> = {}) => run<{ invoiceId: string }>("createInvoice", { customerName: NAME, customerPhone: "9876543210", items, gstRateBps: 0, paymentStatus: "partial", paidPaise: 200_000, paymentMethod: "cash", clientRequestId: rid(), ...over });
const ledger = () => h.db.all("moneyTransactions") as { id: string; kind: string; signedPaise: number; amountPaise: number; detail: string; voided: boolean; customerName: string | null; invoiceCode: string | null; createdBy: { uid: string } }[];
const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const summary = () => run<{ incomePaise: number; refundsPaise: number; expensesPaise: number; netProfitPaise: number; pendingPaise: number; monthly: { month: string; incomePaise: number; expensesPaise: number; netPaise: number }[]; daily: { date: string }[]; history: unknown[] }>("getMoneySummary", { from: "2000-01-01", to: "2100-01-01" });

async function seedJob(id: string, over: Record<string, unknown> = {}) {
  await h.db.doc(`customerProfiles/cust_${id}`).set({ id: `cust_${id}`, code: `CUS-${id}`, name: NAME, phone: "+919876500000", stats: { services: 1, bookings: 0, totalPaidPaise: 0 }, createdAt: new Date() });
  await h.db.doc(`serviceJobs/${id}`).set({ id, code: `SRV-${id}`, repairId: `RLR-${id}`, customerId: `cust_${id}`, customerName: NAME, customerPhone: "+919876500000", dealerId: null, status: "DELIVERED", laptop: { brand: "HP", model: "Pavilion" }, problems: [], problemDescription: "Screen", finance: { chargesTotalPaise: 500_000, netPaidPaise: 0, invoiceId: null, invoiceCode: null }, ...over });
}

beforeEach(() => {
  h.db = new FakeDb();
  h.uploads = [];
  h.uploadFails = false;
  as(ADMIN);
});

describe("income from invoice payments", () => {
  it("advance, part and final payments each become one income record (with who/what), and retries never duplicate", async () => {
    as(STAFF_PAY);
    const { invoiceId } = await create();
    const req = rid();
    await run("recordInvoicePayment", { invoiceId, amountPaise: 300_000, paymentMethod: "upi", clientRequestId: req });
    await run("recordInvoicePayment", { invoiceId, amountPaise: 300_000, paymentMethod: "upi", clientRequestId: req }); // retry
    await run("recordInvoicePayment", { invoiceId, amountPaise: 500_000, paymentMethod: "cash", clientRequestId: rid() });
    const l = ledger();
    expect(l.map((e) => [e.kind, e.detail, e.amountPaise])).toEqual([["income", "advance", 200_000], ["income", "payment", 300_000], ["income", "final", 500_000]]);
    expect(l.every((e) => e.customerName === NAME && e.invoiceCode && e.createdBy.uid === "staff3")).toBe(true);
    as(ADMIN);
    const s = await summary();
    expect(s.incomePaise).toBe(1_000_000);
    expect(s.pendingPaise).toBe(0);
  });

  it("an unpaid balance is pending, never income; a correction and a cancelled invoice reverse income", async () => {
    const { invoiceId } = await create(); // ₹2,000 received of ₹10,000
    let s = await summary();
    expect(s.incomePaise).toBe(200_000);
    expect(s.pendingPaise).toBe(800_000);
    await run("updateInvoicePayment", { invoiceId, paymentStatus: "partial", paidPaise: 150_000, paymentMethod: "cash" }); // admin fixes a mistake
    s = await summary();
    expect(s.incomePaise).toBe(150_000);
    expect(s.refundsPaise).toBe(50_000);
    await run("cancelInvoice", { invoiceId, reason: "Customer cancelled" });
    s = await summary();
    expect(s.incomePaise).toBe(0);
    expect(s.pendingPaise).toBe(0);
    expect(ledger().find((e) => e.detail === "cancelled")?.signedPaise).toBe(-150_000);
  });
});

describe("income from repair payments and refunds", () => {
  it("records the payment and the refund separately and the net is correct", async () => {
    await seedJob("j1");
    await run("createPayment", { serviceId: "j1", amountPaise: 500_000, method: "cash", clientRequestId: rid() });
    await run("recordRefund", { serviceId: "j1", amountPaise: 100_000, method: "cash", reason: "Part returned", clientRequestId: rid() });
    const s = await summary();
    expect(s.incomePaise).toBe(400_000);
    expect(s.refundsPaise).toBe(100_000);
    expect(ledger().map((e) => e.detail).sort()).toEqual(["payment", "refund"]);
  });
});

describe("expenses and profit", () => {
  it("an expense is recorded once; removing it keeps the history but stops counting it; net profit = income − expenses", async () => {
    const req = rid();
    const exp = { date: today, category: "rent", title: `${NAME} rent`, amountPaise: 300_000, method: "upi", vendor: "Landlord", clientRequestId: req };
    const { expenseId } = await run<{ expenseId: string }>("createExpense", exp);
    await run("createExpense", exp); // retry: no duplicate
    await create({ paymentStatus: "paid" }); // ₹10,000 received
    let s = await summary();
    expect(s.expensesPaise).toBe(300_000);
    expect(s.netProfitPaise).toBe(1_000_000 - 300_000);
    const month = today.slice(0, 7);
    expect(s.monthly.find((m) => m.month === month)).toMatchObject({ incomePaise: 1_000_000, expensesPaise: 300_000, netPaise: 700_000 });
    await run("deleteExpense", { expenseId, reason: "Entered twice" });
    expect(h.db.all("expenses")[0]).toMatchObject({ voided: true, voidReason: "Entered twice" });
    s = await summary();
    expect(s.expensesPaise).toBe(0);
    expect(ledger().find((e) => e.kind === "expense")?.voided).toBe(true);
  });

  it("stock bought with a cost is recorded as a parts purchase expense", async () => {
    await h.db.doc("inventoryItems/it1").set({ id: "it1", name: "Keyboard", sku: "KB1", stock: 0, reserved: 0, active: true, supplierId: null, reorderLevel: 0 });
    await run("recordStockMovement", { itemId: "it1", type: "STOCK_IN", quantity: 3, unitCostPaise: 50_000, clientRequestId: rid() });
    const e = ledger().find((x) => x.kind === "expense")!;
    expect(e).toMatchObject({ amountPaise: 150_000, detail: "purchase" });
  });

  it("only the admin (or staff with payments access) can see the money summary; sync of old records is idempotent", async () => {
    as(STAFF_INV);
    await expect(summary()).rejects.toMatchObject({ code: "FORBIDDEN" });
    as(ADMIN);
    // An old invoice saved before money records existed:
    await h.db.doc("productInvoices/old1").set({ id: "old1", code: "INV-OLD", customerName: NAME, status: "issued", totalPaise: 50_000, paidPaise: 50_000, paymentMethod: "cash" });
    const a = await run<{ added: number }>("syncMoneyRecords", {});
    const b = await run<{ added: number }>("syncMoneyRecords", {});
    expect(a.added).toBe(1);
    expect(b.added).toBe(0);
    expect((await summary()).incomePaise).toBe(50_000);
  });
});

describe("Order received – payment balance amounts", () => {
  it("uses the linked invoice payments when there is an invoice, otherwise the repair's own payments", async () => {
    await seedJob("j2", { status: "REPAIR_IN_PROGRESS", finance: { chargesTotalPaise: 400_000, netPaidPaise: 100_000, invoiceId: null, invoiceCode: null } });
    as(STAFF_PAY);
    let b = await run<{ source: string; totalPaise: number; receivedPaise: number; balancePaise: number }>("getOrderBalance", { serviceId: "j2" });
    expect(b).toMatchObject({ source: "repair", totalPaise: 400_000, receivedPaise: 100_000, balancePaise: 300_000 });
    await create({ serviceId: "j2", paidPaise: 250_000 });
    b = await run("getOrderBalance", { serviceId: "j2" });
    expect(b).toMatchObject({ source: "invoice", totalPaise: 1_000_000, receivedPaise: 250_000, balancePaise: 750_000 });
    as(STAFF_NONE);
    await h.db.doc("users/x").set({});
    await expect(run("getOrderBalance", { serviceId: "j2" })).resolves.toBeTruthy(); // services.view is enough to message the customer
  });
});

describe("shared customer management", () => {
  it("adds a customer once (same mobile → existing customer), lists and edits; staff cannot change the mobile number", async () => {
    as(STAFF_PAY);
    const a = await run<{ customerId: string; duplicate: boolean }>("createCustomer", { name: NAME, phone: "9000000001", notes: "Prefers UPI" });
    const b = await run<{ customerId: string; duplicate: boolean }>("createCustomer", { name: "Someone else", phone: "+91 90000 00001" });
    expect(b).toMatchObject({ customerId: a.customerId, duplicate: true });
    expect(h.db.all("customerProfiles")).toHaveLength(1);
    const list = await run<{ customers: { id: string }[] }>("listCustomers", {});
    expect(list.customers.map((c) => c.id)).toEqual([a.customerId]);
    await run("updateCustomer", { customerId: a.customerId, name: `${NAME} updated`, email: "test@example.com" });
    expect(h.db.all("customerProfiles")[0]).toMatchObject({ name: `${NAME} updated`, email: "test@example.com" });
    await expect(run("updateCustomer", { customerId: a.customerId, name: NAME, phone: "9000000002" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    as(ADMIN);
    await run("updateCustomer", { customerId: a.customerId, name: NAME, phone: "9000000002" });
    expect(h.db.all("customerProfiles")[0]!.phone).toBe("+919000000002");
    const profile = await run<{ customer: { notes: string }; invoiceBalancePaise: number }>("getCustomerHistory", { customerId: a.customerId });
    expect(profile.customer.notes).toBe("Prefers UPI");
    expect(h.db.all("auditLogs").filter((x) => String(x.action).startsWith("customer."))).toHaveLength(3);
    as(STAFF_NONE);
    await expect(run("listCustomers", {})).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
