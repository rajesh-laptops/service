/**
 * Product invoices and refurbished laptop sales, run through the real command gateway against an
 * in-memory Firestore. Only sign-in and the Storage upload are stubbed.
 */
import { computeInvoiceTotals, resolveInvoicePayment } from "@lsc/business-rules";
// pdf-lib is a dependency of the server package only.
import { PDFDocument } from "../../../../packages/server/node_modules/pdf-lib";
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

import { executeCommand, getProductInvoicePdfFor, getSharedInvoicePdf } from "@lsc/server";

const NAME = "TEST – Claude – delete me";
const ADMIN: TestCaller = { uid: "admin1", role: "admin", displayName: NAME, permissions: [], status: "active" };
const STAFF_INV: TestCaller = { uid: "staff1", role: "staff", displayName: `${NAME} staff`, permissions: ["invoices.create", "sales.create"], status: "active" };
const STAFF_NONE: TestCaller = { uid: "staff2", role: "staff", displayName: `${NAME} staff2`, permissions: ["services.view"], status: "active" };

const run = <T = Record<string, unknown>>(command: string, input: unknown) =>
  executeCommand(command, input, { idToken: "t", requestId: "test", ip: "127.0.0.1", processNotifications: false }) as Promise<T>;
const as = (c: TestCaller) => { h.caller = c; };
let n = 0;
const rid = () => `test-req-${Date.now()}-${++n}-abcdefgh`;

const invoiceInput = (over: Record<string, unknown> = {}) => ({
  customerName: NAME,
  customerPhone: "9876543210",
  items: [
    { productName: "Laptop charger 65W", brand: "Dell", model: "LA65NS2", quantity: 2, unitPricePaise: 150_000, discountPaise: 10_000 },
    { productName: "Wireless mouse", brand: "Logitech", quantity: 1, unitPricePaise: 79_900 },
  ],
  gstRateBps: 1800,
  paymentStatus: "paid",
  paymentMethod: "upi",
  clientRequestId: rid(),
  ...over,
});

const listing = { title: `${NAME} ThinkPad T480`, brand: "Lenovo", model: "T480", processor: "Intel i5", ramGb: 16, storage: "512 GB SSD", display: "14", grade: "A", status: "available", pricePaise: 2_500_000, discountPaise: 100_000, warrantyMonths: 6, images: [] };

beforeEach(() => {
  h.db = new FakeDb();
  h.uploads = [];
  h.uploadFails = false;
  as(ADMIN);
});

describe("invoice maths", () => {
  it("computes line amounts, discount, GST split and total in whole paise", () => {
    const t = computeInvoiceTotals([{ productName: "A", brand: "B", quantity: 2, unitPricePaise: 150_000, discountPaise: 10_000 }, { productName: "C", brand: "D", quantity: 1, unitPricePaise: 79_900 }], 1800);
    expect(t.subtotalPaise).toBe(379_900);
    expect(t.discountPaise).toBe(10_000);
    expect(t.taxableValuePaise).toBe(369_900);
    expect(t.cgstPaise + t.sgstPaise).toBe(t.taxPaise);
    expect(t.taxPaise).toBe(66_582); // 18% of 3699.00 = 665.82
    expect(t.totalPaise).toBe(369_900 + 66_582);
    expect(t.items.map((i) => i.amountPaise)).toEqual([290_000, 79_900]);
  });
  it("rejects a partial payment that is not between 0 and the total", () => {
    expect(resolveInvoicePayment("paid", 1000, undefined)).toBe(1000);
    expect(resolveInvoicePayment("unpaid", 1000, 500)).toBe(0);
    expect(resolveInvoicePayment("partial", 1000, 400)).toBe(400);
    expect(() => resolveInvoicePayment("partial", 1000, 1000)).toThrow();
    expect(() => resolveInvoicePayment("partial", 1000, 0)).toThrow();
  });
});

describe("product invoices", () => {
  it("creates an invoice with server-calculated totals, a unique number, a stored PDF and an audit entry", async () => {
    // The browser cannot change the total: only items go in, totals come out.
    const res = await run<{ invoiceId: string; code: string; totalPaise: number; shareToken: string; duplicate: boolean }>("createInvoice", { ...invoiceInput(), totalPaise: 1 });
    expect(res.duplicate).toBe(false);
    expect(res.totalPaise).toBe(436_482);
    expect(res.code).toMatch(/\d/);
    const doc = h.db.all("productInvoices")[0]!;
    expect(doc).toMatchObject({ code: res.code, kind: "manual", status: "issued", customerPhone: "+919876543210", paymentStatus: "paid", paidPaise: 436_482, balancePaise: 0, gstRateBps: 1800 });
    expect(doc.pdfPath).toBe(`invoices/${res.invoiceId}/${res.code}.pdf`);
    expect(h.uploads).toHaveLength(1);
    expect(h.uploads[0]!.bytes).toBeGreaterThan(1000);
    expect(h.db.all("auditLogs").some((a) => a.action === "invoice.create")).toBe(true);

    const second = await run<{ code: string }>("createInvoice", invoiceInput());
    expect(second.code).not.toBe(res.code);
  });

  it("a retried submit (same request id) returns the same invoice instead of a duplicate", async () => {
    const input = invoiceInput();
    const a = await run<{ invoiceId: string; duplicate: boolean }>("createInvoice", input);
    const b = await run<{ invoiceId: string; duplicate: boolean }>("createInvoice", input);
    expect(b.invoiceId).toBe(a.invoiceId);
    expect(b.duplicate).toBe(true);
    expect(h.db.all("productInvoices")).toHaveLength(1);
  });

  it("validates required fields, optional brand, positive price, quantity, discount and partial payments", async () => {
    await expect(run("createInvoice", invoiceInput({ customerName: "" }))).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(run("createInvoice", invoiceInput({ customerPhone: "12345" }))).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(run("createInvoice", invoiceInput({ items: [] }))).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(run("createInvoice", invoiceInput({ items: [{ productName: "", brand: "Dell", quantity: 1, unitPricePaise: 100 }] }))).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(run("createInvoice", invoiceInput({ items: [{ productName: "X", brand: "Y", quantity: 1, unitPricePaise: 0 }] }))).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(run("createInvoice", invoiceInput({ items: [{ productName: "X", brand: "Y", quantity: 0, unitPricePaise: 100 }] }))).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(run("createInvoice", invoiceInput({ items: [{ productName: "X", brand: "Y", quantity: 1, unitPricePaise: 100, discountPaise: 200 }] }))).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(run("createInvoice", invoiceInput({ gstRateBps: 1000 }))).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(run("createInvoice", invoiceInput({ paymentStatus: "partial", paidPaise: 99_999_999 }))).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(h.db.all("productInvoices")).toHaveLength(0);

    // Brand is optional so repair charges / services save cleanly without a brand.
    const repairInv = await run<{ invoiceId: string; totalPaise: number }>(
      "createInvoice",
      invoiceInput({ items: [{ productName: "Motherboard IC repair", quantity: 1, unitPricePaise: 250_000 }], gstRateBps: 0 }),
    );
    expect(repairInv.totalPaise).toBe(250_000);
    expect(h.db.all("productInvoices")[0]).toMatchObject({ id: repairInv.invoiceId, totalPaise: 250_000 });
  });

  it("edits a saved manual invoice, recalculates totals server-side, updates PDF, and enforces ownership/cancellation rules", async () => {
    as(STAFF_INV);
    const inv = await run<{ invoiceId: string; totalPaise: number }>(
      "createInvoice",
      invoiceInput({ items: [{ productName: "General service", quantity: 1, unitPricePaise: 100_000 }], gstRateBps: 0, paymentStatus: "partial", paidPaise: 50_000 }),
    );
    // Creator can edit items, add GST, and increase payment
    const updated = await run<{ invoiceId: string; totalPaise: number }>("updateInvoice", {
      invoiceId: inv.invoiceId,
      customerName: "Ravi Kumar",
      customerPhone: "9876543210",
      items: [{ productName: "Screen replacement", brand: "HP", quantity: 1, unitPricePaise: 200_000, discountPaise: 20_000 }],
      gstRateBps: 1800,
      paymentStatus: "paid",
      paymentMethod: "upi",
      notes: "90 day warranty",
    });
    expect(updated.totalPaise).toBe(212_400); // (2000 - 200) * 1.18
    expect(h.db.all("productInvoices")[0]).toMatchObject({
      id: inv.invoiceId,
      customerName: "Ravi Kumar",
      totalPaise: 212_400,
      paidPaise: 212_400,
      balancePaise: 0,
      notes: "90 day warranty",
    });
    expect(h.db.all("auditLogs").some((a) => a.action === "invoice.update")).toBe(true);

    // Staff cannot reduce paid amount during edit
    await expect(
      run("updateInvoice", {
        invoiceId: inv.invoiceId,
        customerName: "Ravi Kumar",
        customerPhone: "9876543210",
        items: [{ productName: "Screen replacement", quantity: 1, unitPricePaise: 100_000 }],
        gstRateBps: 0,
        paymentStatus: "unpaid",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Admin can cancel, and cancelled invoices cannot be edited
    as(ADMIN);
    await run("cancelInvoice", { invoiceId: inv.invoiceId, reason: "duplicate test" });
    await expect(
      run("updateInvoice", {
        invoiceId: inv.invoiceId,
        customerName: "Ravi Kumar",
        customerPhone: "9876543210",
        items: [{ productName: "Screen replacement", quantity: 1, unitPricePaise: 100_000 }],
        gstRateBps: 0,
        paymentStatus: "paid",
      }),
    ).rejects.toMatchObject({ code: "BUSINESS_RULE" });
  });

  it("records partial payments and lets staff mark them paid later", async () => {
    as(STAFF_INV);
    const inv = await run<{ invoiceId: string; totalPaise: number }>("createInvoice", invoiceInput({ paymentStatus: "partial", paidPaise: 100_000 }));
    expect(h.db.all("productInvoices")[0]).toMatchObject({ paymentStatus: "partial", paidPaise: 100_000, balancePaise: inv.totalPaise - 100_000 });
    await run("updateInvoicePayment", { invoiceId: inv.invoiceId, paymentStatus: "paid", paymentMethod: "cash" });
    expect(h.db.all("productInvoices")[0]).toMatchObject({ paymentStatus: "paid", paidPaise: inv.totalPaise, balancePaise: 0 });
    // Staff cannot reduce what was paid; admin can (correction).
    await expect(run("updateInvoicePayment", { invoiceId: inv.invoiceId, paymentStatus: "unpaid" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    as(ADMIN);
    await run("updateInvoicePayment", { invoiceId: inv.invoiceId, paymentStatus: "unpaid" });
    expect(h.db.all("productInvoices")[0]).toMatchObject({ paymentStatus: "unpaid", paidPaise: 0 });
  });

  it("enforces permissions: no access without invoices.*, staff see only their own, only admin cancels", async () => {
    as(STAFF_NONE);
    await expect(run("createInvoice", invoiceInput())).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(run("listInvoices", {})).rejects.toMatchObject({ code: "FORBIDDEN" });

    as(ADMIN);
    await run("createInvoice", invoiceInput());
    as(STAFF_INV);
    const mine = await run<{ invoiceId: string }>("createInvoice", invoiceInput());
    const list = await run<{ invoices: { id: string }[]; scope: string }>("listInvoices", {});
    expect(list.scope).toBe("mine");
    expect(list.invoices.map((i) => i.id)).toEqual([mine.invoiceId]);
    await expect(run("cancelInvoice", { invoiceId: mine.invoiceId, reason: "wrong customer" })).rejects.toMatchObject({ code: "FORBIDDEN" });

    as(ADMIN);
    expect((await run<{ invoices: unknown[]; scope: string }>("listInvoices", {})).invoices).toHaveLength(2);
    await run("cancelInvoice", { invoiceId: mine.invoiceId, reason: "wrong customer" });
    expect(h.db.all("productInvoices").find((i) => i.id === mine.invoiceId)).toMatchObject({ status: "cancelled", cancelledReason: "wrong customer" });
  });

  it("serves the PDF to the team and to the customer's link only with the right token", async () => {
    const inv = await run<{ invoiceId: string; code: string; shareToken: string }>("createInvoice", invoiceInput());
    const team = await getProductInvoicePdfFor({ ...ADMIN, email: null, phone: null, customerId: null, dealerId: null, dealerPermissions: [], preferredLocale: "en" } as never, inv.invoiceId);
    const doc = await PDFDocument.load(team.bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(team.filename).toBe(`${inv.code}.pdf`);
    const shared = await getSharedInvoicePdf(inv.invoiceId, inv.shareToken);
    expect(shared.bytes.length).toBeGreaterThan(1000);
    await expect(getSharedInvoicePdf(inv.invoiceId, "x".repeat(32))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getProductInvoicePdfFor({ ...STAFF_NONE } as never, inv.invoiceId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("keeps the invoice when the PDF upload fails (PDF is still generated on demand)", async () => {
    h.uploadFails = true;
    const inv = await run<{ invoiceId: string; shareToken: string }>("createInvoice", invoiceInput());
    expect(h.db.all("productInvoices")[0]).toMatchObject({ id: inv.invoiceId, pdfPath: null, status: "issued" });
    expect((await getSharedInvoicePdf(inv.invoiceId, inv.shareToken)).bytes.length).toBeGreaterThan(1000);
  });

  it("renders a long multi-item invoice on several pages", async () => {
    const items = Array.from({ length: 40 }, (_, i) => ({ productName: `Item ${i + 1} with a fairly long product description`, brand: "HP", quantity: 1, unitPricePaise: 10_000 }));
    const inv = await run<{ invoiceId: string; shareToken: string }>("createInvoice", invoiceInput({ items }));
    const pdf = await PDFDocument.load((await getSharedInvoicePdf(inv.invoiceId, inv.shareToken)).bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(1);
  });
});

describe("refurbished laptop sales", () => {
  async function newListing() {
    return (await run<{ listingId: string }>("upsertRefurbishedListing", listing)).listingId;
  }
  const saleInput = (listingId: string, over: Record<string, unknown> = {}) => ({ listingId, customerName: NAME, customerPhone: "9123456789", sellingPricePaise: 2_400_000, discountPaise: 50_000, paymentStatus: "paid", paymentMethod: "cash", clientRequestId: rid(), ...over });

  it("records the sale, creates its invoice and marks the laptop sold in one step", async () => {
    const listingId = await newListing();
    as(STAFF_INV);
    const sale = await run<{ saleId: string; code: string; invoiceId: string; invoiceCode: string; totalPaise: number }>("recordRefurbishedSale", saleInput(listingId));
    expect(sale.code).toMatch(/^SALE/);
    expect(sale.totalPaise).toBe(2_350_000);
    expect(h.db.all("refurbishedListings")[0]).toMatchObject({ status: "sold", soldSaleId: sale.saleId });
    expect(h.db.all("refurbishedSales")[0]).toMatchObject({ code: sale.code, status: "completed", listingId, totalPaise: 2_350_000, invoiceId: sale.invoiceId, customerPhone: "+919123456789" });
    expect(h.db.all("productInvoices")[0]).toMatchObject({ id: sale.invoiceId, kind: "refurbished_sale", saleCode: sale.code, warrantyMonths: 6, totalPaise: 2_350_000 });
    expect(h.db.all("auditLogs").some((a) => a.action === "refurbished.sale")).toBe(true);
    expect(h.uploads).toHaveLength(1);
  });

  it("can never sell the same laptop twice", async () => {
    const listingId = await newListing();
    await run("recordRefurbishedSale", saleInput(listingId));
    await expect(run("recordRefurbishedSale", saleInput(listingId))).rejects.toMatchObject({ code: "CONFLICT" });
    // Even trying to set it back to available by editing is refused while a sale exists.
    await expect(run("upsertRefurbishedListing", { ...listing, listingId, status: "available" })).rejects.toBeTruthy();
    expect(h.db.all("refurbishedSales")).toHaveLength(1);
    expect(h.db.all("productInvoices")).toHaveLength(1);
  });

  it("two people selling at the same moment: only one succeeds", async () => {
    const listingId = await newListing();
    const results = await Promise.allSettled([run("recordRefurbishedSale", saleInput(listingId)), run("recordRefurbishedSale", saleInput(listingId))]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(h.db.all("refurbishedSales")).toHaveLength(1);
  });

  it("a retried submit returns the same sale; hidden or deleted laptops cannot be sold", async () => {
    const listingId = await newListing();
    const input = saleInput(listingId);
    const a = await run<{ saleId: string }>("recordRefurbishedSale", input);
    const b = await run<{ saleId: string; duplicate: boolean }>("recordRefurbishedSale", input);
    expect(b).toMatchObject({ saleId: a.saleId, duplicate: true });

    const hidden = (await run<{ listingId: string }>("upsertRefurbishedListing", { ...listing, status: "hidden" })).listingId;
    await expect(run("recordRefurbishedSale", saleInput(hidden))).rejects.toMatchObject({ code: "BUSINESS_RULE" });
    const gone = await newListing();
    await run("deleteRefurbishedListing", { listingId: gone });
    await expect(run("recordRefurbishedSale", saleInput(gone))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("staff without sales permission cannot sell; only admin cancels, which puts the laptop back in stock", async () => {
    const listingId = await newListing();
    as(STAFF_NONE);
    await expect(run("recordRefurbishedSale", saleInput(listingId))).rejects.toMatchObject({ code: "FORBIDDEN" });
    as(STAFF_INV);
    const sale = await run<{ saleId: string; invoiceId: string }>("recordRefurbishedSale", saleInput(listingId));
    await expect(run("cancelRefurbishedSale", { saleId: sale.saleId, reason: "customer returned" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    as(ADMIN);
    await run("cancelRefurbishedSale", { saleId: sale.saleId, reason: "customer returned" });
    expect(h.db.all("refurbishedListings")[0]).toMatchObject({ status: "available", soldSaleId: null });
    expect(h.db.all("refurbishedSales")[0]).toMatchObject({ status: "cancelled" });
    expect(h.db.all("productInvoices")[0]).toMatchObject({ status: "cancelled" });
    // Back in stock → can be sold again.
    await run("recordRefurbishedSale", saleInput(listingId));
    expect(h.db.all("refurbishedListings")[0]).toMatchObject({ status: "sold" });
  });

  it("lists sales history for admin", async () => {
    const listingId = await newListing();
    await run("recordRefurbishedSale", saleInput(listingId));
    const { sales } = await run<{ sales: { code: string; shareToken: string; laptop: { title: string } }[] }>("listRefurbishedSales", {});
    expect(sales).toHaveLength(1);
    expect(sales[0]!.laptop.title).toBe(listing.title);
    expect(sales[0]!.shareToken.length).toBeGreaterThan(20);
  });
});
