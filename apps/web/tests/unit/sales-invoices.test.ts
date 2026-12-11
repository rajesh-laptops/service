/**
 * Product invoices and refurbished laptop sales, run through the real command gateway against an
 * in-memory Firestore. Only sign-in and the Storage upload are stubbed.
 */
import { computeInvoiceTotals, resolveInvoicePayment } from "@lsc/business-rules";
// pdf-lib is a dependency of the server package only.
import { PDFDocument } from "../../../../packages/server/node_modules/pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

import {
  buildInvoiceTemplatePayload,
  executeCommand,
  formatWhatsAppAmount,
  getProductInvoicePdfFor,
  getSharedInvoicePdf,
  INVOICE_WHATSAPP_TEMPLATE_CATEGORY,
  INVOICE_WHATSAPP_TEMPLATE_LANGUAGE,
  INVOICE_WHATSAPP_TEMPLATE_NAME,
  processWhatsAppWebhookPayload,
} from "@lsc/server";
import { GET as whatsappWebhookGet, POST as whatsappWebhookPost } from "@/app/api/whatsapp/webhook/route";
import { createHmac } from "node:crypto";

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

const SAVED_ENV = {
  token: process.env.WHATSAPP_ACCESS_TOKEN,
  phoneId: process.env.WHATSAPP_PHONE_NUMBER_ID,
  secret: process.env.WHATSAPP_APP_SECRET,
  verify: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
};
const origFetch = globalThis.fetch;

beforeEach(() => {
  h.db = new FakeDb();
  h.uploads = [];
  h.uploadFails = false;
  delete process.env.WHATSAPP_ACCESS_TOKEN;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  delete process.env.WHATSAPP_APP_SECRET;
  delete process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  globalThis.fetch = origFetch;
  as(ADMIN);
});

afterEach(() => {
  globalThis.fetch = origFetch;
  for (const [k, v] of [
    ["WHATSAPP_ACCESS_TOKEN", SAVED_ENV.token],
    ["WHATSAPP_PHONE_NUMBER_ID", SAVED_ENV.phoneId],
    ["WHATSAPP_APP_SECRET", SAVED_ENV.secret],
    ["WHATSAPP_WEBHOOK_VERIFY_TOKEN", SAVED_ENV.verify],
  ] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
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

describe("WhatsApp invoice_generated automatic PDF delivery", () => {
  it("formats amount without leading ₹ because template literal contains ₹{{4}}", () => {
    expect(INVOICE_WHATSAPP_TEMPLATE_NAME).toBe("invoice_generated");
    expect(INVOICE_WHATSAPP_TEMPLATE_CATEGORY).toBe("UTILITY");
    expect(INVOICE_WHATSAPP_TEMPLATE_LANGUAGE).toBe("en");
    expect(formatWhatsAppAmount(2_450_000)).toBe("24,500.00");
    expect(formatWhatsAppAmount(436_482)).toBe("4,364.82");

    const payload = buildInvoiceTemplatePayload({
      to: "919876543210",
      mediaId: "media_123",
      filename: "INV-2026-0001.pdf",
      customerName: "Ravi Kumar",
      invoiceNumber: "INV-2026-0001",
      productLabel: "Lenovo ThinkPad T480",
      totalPaise: 2_450_000,
      paymentStatus: "paid",
    });
    expect(payload.template.name).toBe("invoice_generated");
    expect(payload.template.language.code).toBe("en");
    expect(payload.template.components[0]!.parameters[0]).toEqual({
      type: "document",
      document: { id: "media_123", filename: "INV-2026-0001.pdf" },
    });
    const bodyTexts = payload.template.components[1]!.parameters.map((p) => (p.type === "text" ? p.text : ""));
    expect(bodyTexts).toEqual(["Ravi Kumar", "INV-2026-0001", "Lenovo ThinkPad T480", "24,500.00", "Paid"]);
    expect(bodyTexts[3]).not.toContain("₹");
  });

  it("uploads PDF to WhatsApp Cloud API, sends invoice_generated, records messageId and blocks duplicate sends", async () => {
    process.env.WHATSAPP_ACCESS_TOKEN = "wa-test-token";
    process.env.WHATSAPP_PHONE_NUMBER_ID = "1029384756";
    const calls: { url: string; body?: unknown; isFormData: boolean }[] = [];
    globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const isFormData = init?.body instanceof FormData;
      calls.push({ url: u, body: isFormData ? "FormData" : JSON.parse(String(init?.body ?? "{}")), isFormData });
      if (u.endsWith("/media")) {
        return new Response(JSON.stringify({ id: "meta_media_999" }), { status: 200 });
      }
      if (u.endsWith("/messages")) {
        return new Response(JSON.stringify({ messages: [{ id: "wamid.HBgMOTE5ODc2" }] }), { status: 200 });
      }
      return new Response("unexpected", { status: 500 });
    }) as never;

    const inv = await run<{ invoiceId: string; code: string; whatsappDelivery: { status: string; messageId: string; mediaId: string; attempts: number } }>(
      "createInvoice",
      invoiceInput(),
    );
    expect(inv.whatsappDelivery).toMatchObject({
      status: "sent",
      messageId: "wamid.HBgMOTE5ODc2",
      mediaId: "meta_media_999",
      attempts: 1,
      templateName: "invoice_generated",
    });
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url).toBe("https://graph.facebook.com/v21.0/1029384756/media");
    expect(calls[0]!.isFormData).toBe(true);
    expect(calls[1]!.url).toBe("https://graph.facebook.com/v21.0/1029384756/messages");
    const sentPayload = calls[1]!.body as ReturnType<typeof buildInvoiceTemplatePayload>;
    expect(sentPayload.to).toBe("919876543210");
    expect(sentPayload.template.name).toBe("invoice_generated");
    const fourthParam = sentPayload.template.components[1]!.parameters[3]!;
    expect(fourthParam.type === "text" ? fourthParam.text : "").toBe("4,364.82");

    // Retrying an already sent invoice never sends a duplicate message.
    const retry = await run<{ whatsappDelivery: { status: string; attempts: number } }>("retryInvoiceWhatsApp", { invoiceId: inv.invoiceId });
    expect(retry.whatsappDelivery).toMatchObject({ status: "sent", attempts: 1 });
    expect(calls).toHaveLength(2);
  });

  it("saves the invoice even if WhatsApp API fails, records failure, and succeeds on retry", async () => {
    process.env.WHATSAPP_ACCESS_TOKEN = "wa-test-token";
    process.env.WHATSAPP_PHONE_NUMBER_ID = "1029384756";
    let failSend = true;
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith("/media")) return new Response(JSON.stringify({ id: "meta_media_1" }), { status: 200 });
      if (failSend) {
        return new Response(JSON.stringify({ error: { message: "Template paused", code: 132015 } }), { status: 400 });
      }
      return new Response(JSON.stringify({ messages: [{ id: "wamid.RETRY_OK" }] }), { status: 200 });
    }) as never;

    const inv = await run<{ invoiceId: string; code: string; whatsappDelivery: { status: string; lastError: string; attempts: number } }>(
      "createInvoice",
      invoiceInput(),
    );
    expect(inv.invoiceId).toBeTruthy();
    expect(h.db.all("productInvoices")).toHaveLength(1);
    expect(inv.whatsappDelivery).toMatchObject({ status: "failed", attempts: 1 });
    expect(inv.whatsappDelivery.lastError).toContain("Template paused");

    failSend = false;
    const retried = await run<{ whatsappDelivery: { status: string; messageId: string; attempts: number; lastError: string | null } }>(
      "retryInvoiceWhatsApp",
      { invoiceId: inv.invoiceId },
    );
    expect(retried.whatsappDelivery).toMatchObject({
      status: "sent",
      messageId: "wamid.RETRY_OK",
      attempts: 2,
      lastError: null,
    });
  });

  it("auto-delivers PDF via WhatsApp on refurbished laptop sale too", async () => {
    process.env.WHATSAPP_ACCESS_TOKEN = "wa-test-token";
    process.env.WHATSAPP_PHONE_NUMBER_ID = "1029384756";
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith("/media")) return new Response(JSON.stringify({ id: "sale_media_1" }), { status: 200 });
      return new Response(JSON.stringify({ messages: [{ id: "wamid.SALE_OK" }] }), { status: 200 });
    }) as never;

    const listingId = (await run<{ listingId: string }>("upsertRefurbishedListing", listing)).listingId;
    const sale = await run<{ saleId: string; invoiceId: string; whatsappDelivery: { status: string; messageId: string } }>(
      "recordRefurbishedSale",
      { listingId, customerName: NAME, customerPhone: "9123456789", sellingPricePaise: 2_400_000, discountPaise: 50_000, paymentStatus: "paid", paymentMethod: "cash", clientRequestId: rid() },
    );
    expect(sale.whatsappDelivery).toMatchObject({ status: "sent", messageId: "wamid.SALE_OK" });
    const list = await run<{ sales: { invoiceId: string; whatsappDelivery: { status: string } }[] }>("listRefurbishedSales", {});
    expect(list.sales[0]!.whatsappDelivery).toMatchObject({ status: "sent" });
  });

  it("verifies WhatsApp webhook token/HMAC signature and updates delivered/read receipt status", async () => {
    process.env.WHATSAPP_ACCESS_TOKEN = "wa-test-token";
    process.env.WHATSAPP_PHONE_NUMBER_ID = "1029384756";
    process.env.WHATSAPP_APP_SECRET = "super_app_secret";
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = "verify_123";
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith("/media")) return new Response(JSON.stringify({ id: "m1" }), { status: 200 });
      return new Response(JSON.stringify({ messages: [{ id: "wamid.WEBHOOK_1" }] }), { status: 200 });
    }) as never;

    const inv = await run<{ invoiceId: string }>("createInvoice", invoiceInput());

    // Verify challenge GET
    expect((await whatsappWebhookGet(new Request("https://laptoprefix.in/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc"))).status).toBe(403);
    const okGet = await whatsappWebhookGet(new Request("https://laptoprefix.in/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verify_123&hub.challenge=challenge_xyz"));
    expect(okGet.status).toBe(200);
    expect(await okGet.text()).toBe("challenge_xyz");

    // Verify HMAC POST
    const body = JSON.stringify({
      entry: [{ changes: [{ value: { statuses: [{ id: "wamid.WEBHOOK_1", status: "delivered", timestamp: "1796740000" }] } }] }],
    });
    const badSig = await whatsappWebhookPost(new Request("https://laptoprefix.in/api/whatsapp/webhook", { method: "POST", headers: { "x-hub-signature-256": "sha256=deadbeef" }, body }));
    expect(badSig.status).toBe(403);

    const sig = `sha256=${createHmac("sha256", "super_app_secret").update(body, "utf8").digest("hex")}`;
    const okPost = await whatsappWebhookPost(new Request("https://laptoprefix.in/api/whatsapp/webhook", { method: "POST", headers: { "x-hub-signature-256": sig }, body }));
    expect(okPost.status).toBe(200);
    expect(h.db.all("productInvoices").find((d) => d.id === inv.invoiceId)).toMatchObject({
      whatsappDelivery: expect.objectContaining({ status: "delivered", messageId: "wamid.WEBHOOK_1" }),
    });

    await processWhatsAppWebhookPayload({
      entry: [{ changes: [{ value: { statuses: [{ id: "wamid.WEBHOOK_1", status: "read", timestamp: "1796740060" }] } }] }],
    });
    expect(h.db.all("productInvoices").find((d) => d.id === inv.invoiceId)).toMatchObject({
      whatsappDelivery: expect.objectContaining({ status: "read" }),
    });
  });
});
