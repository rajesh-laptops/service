/**
 * Staff invoice module: address, laptop details, due date, service/spare-part lines, edit by staff,
 * and the PDF showing them. Real command gateway + in-memory Firestore.
 */
import { extractText, getDocumentProxy } from "unpdf";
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
  // Real caller building (adds the permissions every staff member always has).
  loadCaller: async () => ((await orig<{ callerFromUserDoc: (d: unknown) => unknown }>()).callerFromUserDoc({ ...h.caller, email: null, phone: null })),
}));
vi.mock("../../../../packages/server/src/media-storage", async (orig) => ({
  ...(await orig<object>()),
  uploadMediaObject: async (bytes: Buffer, o: { folder: string; filename: string }) => {
    if (h.uploadFails) throw new Error("storage down");
    h.uploads.push({ folder: o.folder, filename: o.filename, bytes: bytes.length });
    return { key: `${o.folder}/${o.filename}`, url: `/api/media/${o.folder}/${o.filename}` };
  },
}));

import { executeCommand, getProductInvoicePdfFor } from "@lsc/server";

const NAME = "TEST – Claude – delete me";
const STAFF_INV: TestCaller = { uid: "staff1", role: "staff", displayName: `${NAME} staff`, permissions: ["invoices.create", "sales.create"], status: "active" };
const STAFF_NONE: TestCaller = { uid: "staff2", role: "staff", displayName: `${NAME} staff2`, permissions: ["services.view"], status: "active" };

const run = <T = Record<string, unknown>>(command: string, input: unknown) =>
  executeCommand(command, input, { idToken: "t", requestId: "test", ip: "127.0.0.1", processNotifications: false }) as Promise<T>;
const as = (c: TestCaller) => { h.caller = c; };
let n = 0;
const rid = () => `test-req-${Date.now()}-${++n}-abcdefgh`;

const input = (over: Record<string, unknown> = {}) => ({
  customerName: NAME,
  customerPhone: "9876543210",
  customerAddress: "12-3-45, Mukarampura, Karimnagar",
  deviceDetails: "Dell Latitude 5490 · SN 7XK2",
  items: [
    { productName: "Motherboard repair", quantity: 1, unitPricePaise: 350_000, itemType: "service" },
    { productName: "Keyboard", brand: "Dell", quantity: 1, unitPricePaise: 150_000, discountPaise: 10_000, itemType: "part" },
  ],
  gstRateBps: 1800,
  paymentStatus: "partial",
  paidPaise: 200_000,
  paymentMethod: "upi",
  dueDate: "2026-12-31",
  clientRequestId: rid(),
  ...over,
});

beforeEach(() => {
  h.db = new FakeDb();
  h.uploads = [];
  h.uploadFails = false;
  as(STAFF_INV);
});

const pdfText = async (bytes: Uint8Array) => (await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true })).text;

describe("staff invoice module", () => {
  it("staff create an invoice with address, laptop details, due date and service / spare-part lines; totals are right", async () => {
    const r = await run<{ invoiceId: string; code: string; totalPaise: number }>("createInvoice", input());
    const doc = h.db.all("productInvoices")[0] as Record<string, unknown> & { items: { itemType: string }[] };
    expect(doc).toMatchObject({ customerAddress: "12-3-45, Mukarampura, Karimnagar", deviceDetails: "Dell Latitude 5490 · SN 7XK2", dueDate: "2026-12-31", subtotalPaise: 500_000, discountPaise: 10_000 });
    expect(doc.items.map((i) => i.itemType)).toEqual(["service", "part"]);
    // (5,000 − 100) + 18% GST = 5,782
    expect(r.totalPaise).toBe(578_200);
    expect(doc).toMatchObject({ paidPaise: 200_000, balancePaise: 378_200 });
    expect(r.code).toMatch(/\d/);
  });

  it("the PDF shows the address, laptop, due date and line types", async () => {
    const r = await run<{ invoiceId: string }>("createInvoice", input());
    const pdf = await getProductInvoicePdfFor({ ...STAFF_INV, email: null, phone: null, customerId: null, dealerId: null, dealerPermissions: [], preferredLocale: "en" } as never, r.invoiceId);
    const text = await pdfText(pdf.bytes);
    for (const s of ["Mukarampura, Karimnagar", "Laptop / device:", "Latitude 5490", "Due date:", "Service charge", "Spare part"]) expect(text).toContain(s);
  });

  it("staff can edit their invoice (address, due date, lines) and the list shows the new values", async () => {
    const r = await run<{ invoiceId: string }>("createInvoice", input());
    await run("updateInvoice", { ...input(), invoiceId: r.invoiceId, customerAddress: "New address", dueDate: "2027-01-05", clientRequestId: undefined });
    const list = await run<{ invoices: { id: string; customerAddress: string; dueDate: string; deviceDetails: string }[] }>("listInvoices", {});
    expect(list.invoices.find((x) => x.id === r.invoiceId)).toMatchObject({ customerAddress: "New address", dueDate: "2027-01-05", deviceDetails: "Dell Latitude 5490 · SN 7XK2" });
  });

  it("bad input is refused: wrong line type, bad due date", async () => {
    await expect(run("createInvoice", input({ items: [{ productName: "X", quantity: 1, unitPricePaise: 100, itemType: "gift" }] }))).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(run("createInvoice", input({ dueDate: "31-12-2026" }))).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("every staff member has full invoice work without the admin ticking any invoice permission", async () => {
    as(STAFF_NONE); // only "services.view" is ticked
    const inv = await run<{ invoiceId: string; balancePaise: number }>("createInvoice", input());
    const list = await run<{ invoices: { id: string }[]; scope: string }>("listInvoices", {});
    expect(list.scope).toBe("all"); // sees every invoice, same as admin
    expect(list.invoices.map((r) => r.id)).toContain(inv.invoiceId);
    const pay = await run<{ paidPaise: number; paymentStatus: string }>("recordInvoicePayment", { invoiceId: inv.invoiceId, amountPaise: 100_000, paymentMethod: "cash", clientRequestId: rid() });
    expect(pay.paidPaise).toBe(300_000); // 2,000 advance + 1,000 part payment
    expect(pay.paymentStatus).toBe("partial");
    await expect(run("getInvoiceShare", { invoiceId: inv.invoiceId })).resolves.toBeTruthy();
    // Cancelling stays with the admin.
    await expect(run("cancelInvoice", { invoiceId: inv.invoiceId, reason: "TEST cancel" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
