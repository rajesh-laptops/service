/**
 * Product invoices (manual invoices from the dashboard) and refurbished laptop sales.
 *
 * Guarantees:
 *  - Totals are calculated here (integer paise), never trusted from the browser.
 *  - Invoice numbers come from the shared invoice counter (same series as repair invoices).
 *  - A retried submission (same clientRequestId) returns the first result — no duplicates.
 *  - A laptop is sold inside one transaction that checks it is still available, so it can never
 *    be sold twice; the sale, its invoice and the stock change are written together.
 *  - The PDF is stored in Firebase Storage after the record is saved; if that upload fails the
 *    sale/invoice is still saved and the PDF can be regenerated at any time from the record.
 */
import { computeInvoiceTotals, resolveInvoicePayment, type InvoicePaymentStatus } from "@lsc/business-rules";
import { COLLECTIONS } from "@lsc/constants";
import type {
  cancelInvoiceSchema,
  cancelRefurbishedSaleSchema,
  createInvoiceSchema,
  invoiceRefSchema,
  listInvoicesSchema,
  recordInvoicePaymentSchema,
  recordRefurbishedSaleSchema,
  updateInvoicePaymentSchema,
  updateInvoiceSchema,
  z,
} from "@lsc/validation";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, SYSTEM_ACTOR, type Caller, type CommandContext } from "../context";
import { deterministicId, sha256 } from "../crypto";
import { AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { reserveNumber } from "../ids";
import { uploadMediaObject } from "../media-storage";
import { renderProductInvoicePdf, type ProductInvoicePdfInput } from "../pdf/product-invoice";
import { getSettings } from "../settings";
import { invoiceCancelMoneyEntry, invoiceMoneyEntry, postMoney } from "./money";
import { addTimeline, serviceRef } from "../timeline";

export const PRODUCT_INVOICES = "productInvoices";
export const REFURBISHED_SALES = "refurbishedSales";
const invoices = () => db().collection(PRODUCT_INVOICES);
const sales = () => db().collection(REFURBISHED_SALES);

type Actor = ReturnType<typeof actorOf>;

/**
 * One money movement on an invoice. Entries are only ever appended (never edited or removed), so
 * the invoice keeps a full history of who took or corrected each payment and when.
 */
export interface InvoicePaymentEntry {
  id: string;
  /** advance = first part payment; payment = later or full payment; correction = admin/staff changed the amount; earlier = amount recorded before history existed. */
  kind: "advance" | "payment" | "correction" | "earlier";
  /** Change to the amount received (negative only for an admin correction). */
  amountPaise: number;
  method: string | null;
  /** Total received after this entry. */
  paidAfterPaise: number;
  note: string | null;
  by: Actor;
  atMs: number;
}

/** Hard cap so an invoice document can never grow without limit. */
export const MAX_INVOICE_PAYMENT_ENTRIES = 100;

export function paymentEntry(o: Omit<InvoicePaymentEntry, "id" | "atMs"> & { id?: string; atMs?: number }): InvoicePaymentEntry {
  return { id: o.id ?? randomBytes(9).toString("base64url"), kind: o.kind, amountPaise: o.amountPaise, method: o.method ?? null, paidAfterPaise: o.paidAfterPaise, note: o.note ?? null, by: o.by, atMs: o.atMs ?? Date.now() };
}

/** Entries to append when the amount received changes from `before` to `after` (includes a one-time "earlier" entry for old invoices). */
export function paymentChangeEntries(d: Pick<ProductInvoiceDoc, "paidPaise" | "payments" | "paymentMethod">, after: number, method: string | null, actor: Actor, kind?: InvoicePaymentEntry["kind"], note?: string | null): InvoicePaymentEntry[] {
  const before = d.paidPaise ?? 0;
  if (after === before) return [];
  const out: InvoicePaymentEntry[] = [];
  if (!d.payments?.length && before > 0) out.push(paymentEntry({ id: "earlier", kind: "earlier", amountPaise: before, method: d.paymentMethod ?? null, paidAfterPaise: before, note: null, by: SYSTEM_ACTOR, atMs: Date.now() - 1 }));
  const delta = after - before;
  out.push(paymentEntry({ kind: kind ?? (delta < 0 ? "correction" : before === 0 && after > 0 ? "advance" : "payment"), amountPaise: delta, method: delta > 0 ? method : null, paidAfterPaise: after, note: note ?? null, by: actor }));
  if ((d.payments?.length ?? 0) + out.length > MAX_INVOICE_PAYMENT_ENTRIES) throw new AppError("BUSINESS_RULE", "This invoice has too many payment entries.", { expose: true });
  return out;
}

/** Income records for new payment-history lines (same transaction, deterministic ids). */
function postInvoiceMoney(tx: Parameters<typeof postMoney>[0], d: Pick<ProductInvoiceDoc, "id" | "code" | "customerName" | "serviceId" | "repairId" | "totalPaise">, entries: InvoicePaymentEntry[], totalPaise = d.totalPaise) {
  for (const p of entries) postMoney(tx, invoiceMoneyEntry({ ...d, totalPaise }, p));
}

export interface ProductInvoiceDoc extends Omit<ProductInvoicePdfInput, "issuedAt"> {
  /** Append-only payment history (missing on invoices created before it existed). */
  payments?: InvoicePaymentEntry[];
  id: string;
  issuedAt: Timestamp;
  serviceId: string | null;
  saleId: string | null;
  listingId: string | null;
  pdfPath: string | null;
  /** Secret for the customer's PDF link (sent on WhatsApp). */
  shareToken: string;
  clientRequestId: string;
  createdBy: Actor;
  cancelledReason?: string | null;
}

/* --------------------------------- access --------------------------------- */

function need(ctx: CommandContext, permission: "invoices.create" | "invoices.view" | "sales.create" | "sales.view") {
  const c = ctx.caller;
  if (!c) throw forbidden();
  if (c.role === "admin") return c;
  if (c.role === "staff" && c.permissions.includes(permission)) return c;
  throw forbidden(permission.startsWith("sales") ? "You don't have permission for refurbished sales." : "You don't have permission for invoices.");
}
const isAdmin = (c: Caller) => c.role === "admin";

/* -------------------------------- helpers --------------------------------- */

function totalsOrThrow(items: Parameters<typeof computeInvoiceTotals>[0], gst: number) {
  try {
    return computeInvoiceTotals(items, gst);
  } catch (e) {
    throw new AppError("VALIDATION_FAILED", e instanceof Error ? e.message : "Invalid invoice", { expose: true });
  }
}
function paidOrThrow(status: InvoicePaymentStatus, total: number, paid?: number | null) {
  try {
    return resolveInvoicePayment(status, total, paid);
  } catch (e) {
    throw new AppError("VALIDATION_FAILED", e instanceof Error ? e.message : "Invalid payment", { expose: true, fieldErrors: { paidPaise: [e instanceof Error ? e.message : "Invalid payment"] } });
  }
}

function invoiceDoc(
  ref: { id: string },
  code: string,
  o: {
    kind: ProductInvoiceDoc["kind"];
    customerName: string;
    customerPhone: string;
    totals: ReturnType<typeof computeInvoiceTotals>;
    paymentStatus: InvoicePaymentStatus;
    paidPaise: number;
    paymentMethod: string | null;
    notes: string | null;
    customerAddress?: string | null;
    deviceDetails?: string | null;
    dueDate?: string | null;
    itemTypes?: (string | undefined)[];
    serviceId?: string | null;
    repairId?: string | null;
    saleId?: string | null;
    saleCode?: string | null;
    listingId?: string | null;
    warrantyMonths?: number | null;
    settings: Awaited<ReturnType<typeof getSettings>>;
    clientRequestId: string;
    actor: Actor;
  },
): ProductInvoiceDoc {
  const t = o.totals;
  const p = o.settings.profile;
  return {
    id: ref.id,
    code,
    kind: o.kind,
    status: "issued",
    issuedAt: Timestamp.now(),
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    repairId: o.repairId ?? null,
    saleCode: o.saleCode ?? null,
    customerAddress: o.customerAddress ?? null,
    deviceDetails: o.deviceDetails ?? null,
    dueDate: o.dueDate ?? null,
    items: t.items.map((i, idx) => ({ productName: i.productName, brand: i.brand, model: i.model, quantity: i.quantity, unitPricePaise: i.unitPricePaise, discountPaise: i.discountPaise, amountPaise: i.amountPaise, itemType: (o.itemTypes?.[idx] as "service" | "part" | "product" | undefined) ?? null })),
    subtotalPaise: t.subtotalPaise,
    discountPaise: t.discountPaise,
    taxableValuePaise: t.taxableValuePaise,
    gstRateBps: t.gstRateBps,
    cgstPaise: t.cgstPaise,
    sgstPaise: t.sgstPaise,
    totalPaise: t.totalPaise,
    paymentStatus: o.paymentStatus,
    paidPaise: o.paidPaise,
    balancePaise: t.totalPaise - o.paidPaise,
    paymentMethod: o.paidPaise > 0 ? (o.paymentMethod ?? null) : null,
    payments: o.paidPaise > 0 ? [paymentEntry({ kind: o.paidPaise < t.totalPaise ? "advance" : "payment", amountPaise: o.paidPaise, method: o.paymentMethod ?? null, paidAfterPaise: o.paidPaise, note: null, by: o.actor })] : [],
    notes: o.notes,
    warrantyMonths: o.warrantyMonths ?? null,
    business: { businessName: p?.businessName ?? "Rajesh Laptop Repairs", address: p?.address ?? null, city: p?.city ?? null, pincode: p?.pincode ?? null, phone: p?.phone ?? null, email: p?.email ?? null, gstin: p?.gstin ?? null },
    terms: o.settings.invoiceTerms ?? null,
    serviceId: o.serviceId ?? null,
    saleId: o.saleId ?? null,
    listingId: o.listingId ?? null,
    pdfPath: null,
    shareToken: randomBytes(24).toString("base64url"),
    clientRequestId: o.clientRequestId,
    createdBy: o.actor,
  };
}

const toPdfInput = (d: ProductInvoiceDoc): ProductInvoicePdfInput => ({ ...d, issuedAt: d.issuedAt?.toDate?.() ?? new Date() });

/** Renders and stores the PDF in Firebase Storage. Never throws: returns generated bytes even if Storage fails. */
async function storePdf(invoiceId: string): Promise<{ key: string | null; bytes: Uint8Array | null }> {
  try {
    const snap = await invoices().doc(invoiceId).get();
    if (!snap.exists) return { key: null, bytes: null };
    const d = snap.data() as ProductInvoiceDoc;
    const bytes = await renderProductInvoicePdf(toPdfInput(d));
    try {
      const { key } = await uploadMediaObject(Buffer.from(bytes), { contentType: "application/pdf", folder: `invoices/${invoiceId}`, filename: `${d.code}.pdf` });
      await invoices().doc(invoiceId).update({ pdfPath: key, pdfStoredAt: FieldValue.serverTimestamp() });
      return { key, bytes };
    } catch {
      return { key: null, bytes };
    }
  } catch {
    // Rendering failed unexpectedly: PDF can still be generated on demand from the record.
    return { key: null, bytes: null };
  }
}

export interface InvoiceSummary {
  invoiceId: string;
  code: string;
  totalPaise: number;
  paymentStatus: InvoicePaymentStatus;
  customerName: string;
  customerPhone: string;
  shareToken: string;
  duplicate: boolean;
}
const summary = (d: ProductInvoiceDoc, duplicate: boolean): InvoiceSummary => ({
  invoiceId: d.id,
  code: d.code,
  totalPaise: d.totalPaise,
  paymentStatus: d.paymentStatus,
  customerName: d.customerName,
  customerPhone: d.customerPhone,
  shareToken: d.shareToken,
  duplicate,
});

/* ------------------------------ manual invoices ----------------------------- */

export async function createInvoice(ctx: CommandContext, input: z.output<typeof createInvoiceSchema>): Promise<InvoiceSummary> {
  const caller = need(ctx, "invoices.create");
  const actor = actorOf(ctx);
  const totals = totalsOrThrow(input.items, input.gstRateBps);
  const paidPaise = paidOrThrow(input.paymentStatus, totals.totalPaise, input.paidPaise);
  const ref = invoices().doc(deterministicId("pinv", caller.uid, input.clientRequestId));
  const out = await db().runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    if (existing.exists) return summary(existing.data() as ProductInvoiceDoc, true);
    const settings = await getSettings(tx);
    const job = input.serviceId ? await tx.get(serviceRef(input.serviceId)) : null;
    if (input.serviceId && (!job?.exists || job.get("deleted"))) throw notFound("Repair");
    const number = await reserveNumber(tx, "invoice", settings.numbering.invoice);
    number.commit();
    const doc = invoiceDoc(ref, number.code, {
      kind: "manual",
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      totals,
      paymentStatus: input.paymentStatus,
      paidPaise,
      paymentMethod: input.paymentMethod ?? null,
      notes: input.notes ?? null,
      customerAddress: input.customerAddress ?? null,
      deviceDetails: input.deviceDetails ?? null,
      dueDate: input.dueDate ?? null,
      itemTypes: input.items.map((i) => i.itemType),
      serviceId: input.serviceId ?? null,
      repairId: (job?.get("repairId") as string | undefined) ?? null,
      settings,
      clientRequestId: input.clientRequestId,
      actor,
    });
    tx.create(ref, { ...doc, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    postInvoiceMoney(tx, doc, doc.payments ?? []);
    if (job?.exists) addTimeline(tx, { id: job.id, customerId: String(job.get("customerId") ?? ""), dealerId: (job.get("dealerId") as string | null) ?? null }, { type: "invoice", message: `Invoice ${number.code} issued (${input.items.length} item${input.items.length === 1 ? "" : "s"})`, visibility: "internal", actor });
    writeAudit(tx, { action: "invoice.create", actor, targetType: "productInvoice", targetId: ref.id, summary: `${number.code} · ${input.customerName} · ${totals.totalPaise / 100}`, after: { totalPaise: totals.totalPaise, paymentStatus: input.paymentStatus }, requestId: ctx.requestId });
    return summary(doc, false);
  });
  if (!out.duplicate) await storePdf(out.invoiceId);
  return out;
}

export async function updateInvoice(ctx: CommandContext, input: z.output<typeof updateInvoiceSchema>): Promise<InvoiceSummary> {
  const caller = need(ctx, "invoices.create");
  const actor = actorOf(ctx);
  const totals = totalsOrThrow(input.items, input.gstRateBps);
  const paidPaise = paidOrThrow(input.paymentStatus, totals.totalPaise, input.paidPaise);
  const ref = invoices().doc(input.invoiceId);
  const out = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Invoice");
    const d = snap.data() as ProductInvoiceDoc;
    const owns = isAdmin(caller) || caller.permissions.includes("invoices.view") || d.createdBy?.uid === caller.uid;
    if (!owns) throw forbidden("You can only edit invoices you created.");
    if (d.status === "cancelled") throw new AppError("BUSINESS_RULE", "Cancelled invoices cannot be edited.", { expose: true });
    if (d.kind === "refurbished_sale" || d.saleId) {
      throw new AppError("BUSINESS_RULE", "Laptop sale invoices cannot be edited here. Update the payment or cancel the sale instead.", { expose: true });
    }
    if (paidPaise < d.paidPaise && !isAdmin(caller)) {
      throw forbidden("Only an admin can reduce the amount paid.");
    }
    const entries = paymentChangeEntries(d, paidPaise, input.paymentMethod ?? d.paymentMethod ?? null, actor, paidPaise < d.paidPaise ? "correction" : undefined);
    const patch = {
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      customerAddress: input.customerAddress ?? null,
      deviceDetails: input.deviceDetails ?? null,
      dueDate: input.dueDate ?? null,
      items: totals.items.map((i, idx) => ({ ...i, itemType: input.items[idx]?.itemType ?? null })),
      subtotalPaise: totals.subtotalPaise,
      discountPaise: totals.discountPaise,
      taxableValuePaise: totals.taxableValuePaise,
      gstRateBps: totals.gstRateBps,
      cgstPaise: totals.cgstPaise,
      sgstPaise: totals.sgstPaise,
      totalPaise: totals.totalPaise,
      paymentStatus: input.paymentStatus,
      paidPaise,
      balancePaise: totals.totalPaise - paidPaise,
      paymentMethod: paidPaise > 0 ? (input.paymentMethod ?? d.paymentMethod ?? null) : null,
      notes: input.notes ?? null,
      pdfPath: null,
      updatedAt: FieldValue.serverTimestamp(),
    };
    tx.update(ref, entries.length ? { ...patch, payments: FieldValue.arrayUnion(...entries) } : patch);
    postInvoiceMoney(tx, { ...d, id: ref.id }, entries, totals.totalPaise);
    writeAudit(tx, {
      action: "invoice.update",
      actor,
      targetType: "productInvoice",
      targetId: ref.id,
      summary: `Updated ${d.code} · ${input.customerName} · ₹${(totals.totalPaise / 100).toFixed(2)}`,
      before: { customerName: d.customerName, totalPaise: d.totalPaise, paymentStatus: d.paymentStatus, paidPaise: d.paidPaise },
      after: { customerName: input.customerName, totalPaise: totals.totalPaise, paymentStatus: input.paymentStatus, paidPaise },
      requestId: ctx.requestId,
    });
    return summary({ ...d, ...patch }, false);
  });
  await storePdf(input.invoiceId);
  return out;
}

export async function updateInvoicePayment(ctx: CommandContext, input: z.output<typeof updateInvoicePaymentSchema>) {
  const caller = need(ctx, "invoices.create");
  const actor = actorOf(ctx);
  const ref = invoices().doc(input.invoiceId);
  const out = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Invoice");
    const d = snap.data() as ProductInvoiceDoc;
    const owns = isAdmin(caller) || caller.permissions.includes("invoices.view") || d.createdBy?.uid === caller.uid;
    if (!owns) throw forbidden("You can only update payments on invoices you created.");
    if (d.status === "cancelled") throw new AppError("BUSINESS_RULE", "This invoice was cancelled.", { expose: true });
    const paid = paidOrThrow(input.paymentStatus, d.totalPaise, input.paidPaise);
    if (paid < d.paidPaise && !isAdmin(caller)) throw forbidden("Only an admin can reduce the amount paid.");
    const entries = paymentChangeEntries(d, paid, input.paymentMethod ?? d.paymentMethod ?? null, actor, paid < d.paidPaise ? "correction" : undefined);
    tx.update(ref, { paymentStatus: input.paymentStatus, paidPaise: paid, balancePaise: d.totalPaise - paid, paymentMethod: paid > 0 ? (input.paymentMethod ?? d.paymentMethod ?? null) : null, pdfPath: null, updatedAt: FieldValue.serverTimestamp(), ...(entries.length ? { payments: FieldValue.arrayUnion(...entries) } : {}) });
    postInvoiceMoney(tx, { ...d, id: ref.id }, entries);
    if (d.saleId) tx.update(sales().doc(d.saleId), { paymentStatus: input.paymentStatus, paidPaise: paid, updatedAt: FieldValue.serverTimestamp() });
    writeAudit(tx, { action: "invoice.payment", actor, targetType: "productInvoice", targetId: ref.id, summary: `${d.code}: ${d.paymentStatus} → ${input.paymentStatus} (${paid / 100})`, requestId: ctx.requestId });
    return { invoiceId: ref.id, paymentStatus: input.paymentStatus, paidPaise: paid };
  });
  await storePdf(input.invoiceId);
  return out;
}

/**
 * Record one more payment (advance, part or final payment at delivery). The new amount is added to
 * what was already received; earlier entries are never changed. Retrying with the same
 * clientRequestId returns the first result instead of adding the payment twice.
 */
export async function recordInvoicePayment(ctx: CommandContext, input: z.output<typeof recordInvoicePaymentSchema>) {
  const caller = need(ctx, "invoices.create");
  const actor = actorOf(ctx);
  const ref = invoices().doc(input.invoiceId);
  const out = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Invoice");
    const d = snap.data() as ProductInvoiceDoc;
    const owns = isAdmin(caller) || caller.permissions.includes("invoices.view") || d.createdBy?.uid === caller.uid;
    if (!owns) throw forbidden("You can only take payments on invoices you created.");
    if (d.status === "cancelled") throw new AppError("BUSINESS_RULE", "This invoice was cancelled.", { expose: true });
    const entryId = `p_${input.clientRequestId}`;
    if (d.payments?.some((p) => p.id === entryId)) return { invoiceId: ref.id, paidPaise: d.paidPaise, balancePaise: d.balancePaise, paymentStatus: d.paymentStatus, duplicate: true };
    const balance = d.totalPaise - (d.paidPaise ?? 0);
    if (balance <= 0) throw new AppError("BUSINESS_RULE", "This invoice is already fully paid.", { expose: true });
    if (input.amountPaise > balance) {
      const msg = `The amount is more than the balance (₹${(balance / 100).toFixed(2)}).`;
      throw new AppError("VALIDATION_FAILED", msg, { expose: true, fieldErrors: { amountPaise: [msg] } });
    }
    const paid = (d.paidPaise ?? 0) + input.amountPaise;
    const status: InvoicePaymentStatus = paid >= d.totalPaise ? "paid" : "partial";
    const entries = paymentChangeEntries(d, paid, input.paymentMethod, actor, (d.paidPaise ?? 0) === 0 && status === "partial" ? "advance" : "payment", input.note ?? null);
    entries[entries.length - 1]!.id = entryId;
    tx.update(ref, { paymentStatus: status, paidPaise: paid, balancePaise: d.totalPaise - paid, paymentMethod: input.paymentMethod, pdfPath: null, updatedAt: FieldValue.serverTimestamp(), payments: FieldValue.arrayUnion(...entries) });
    postInvoiceMoney(tx, { ...d, id: ref.id }, entries);
    if (d.saleId) tx.update(sales().doc(d.saleId), { paymentStatus: status, paidPaise: paid, updatedAt: FieldValue.serverTimestamp() });
    writeAudit(tx, { action: "invoice.payment.add", actor, targetType: "productInvoice", targetId: ref.id, summary: `${d.code}: +₹${(input.amountPaise / 100).toFixed(2)} (${input.paymentMethod}) → received ₹${(paid / 100).toFixed(2)}`, requestId: ctx.requestId });
    return { invoiceId: ref.id, paidPaise: paid, balancePaise: d.totalPaise - paid, paymentStatus: status, duplicate: false };
  });
  if (!out.duplicate) await storePdf(input.invoiceId);
  return out;
}

export async function cancelInvoice(ctx: CommandContext, input: z.output<typeof cancelInvoiceSchema>) {
  const caller = need(ctx, "invoices.create");
  if (!isAdmin(caller)) throw forbidden("Only an admin can cancel an invoice.");
  const actor = actorOf(ctx);
  const ref = invoices().doc(input.invoiceId);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Invoice");
    const d = snap.data() as ProductInvoiceDoc;
    if (d.status === "cancelled") return;
    if (d.saleId) throw new AppError("BUSINESS_RULE", "This invoice belongs to a laptop sale. Cancel the sale instead.", { expose: true });
    tx.update(ref, { status: "cancelled", cancelledReason: input.reason, cancelledAt: FieldValue.serverTimestamp(), pdfPath: null, updatedAt: FieldValue.serverTimestamp() });
    // Money already received on a cancelled invoice is reversed in the money records.
    if ((d.paidPaise ?? 0) > 0) postMoney(tx, invoiceCancelMoneyEntry({ ...d, id: ref.id }, actor, Date.now()));
    writeAudit(tx, { action: "invoice.cancel", actor, targetType: "productInvoice", targetId: ref.id, summary: `Cancelled ${d.code}`, reason: input.reason, requestId: ctx.requestId });
  });
  await storePdf(input.invoiceId);
  return { invoiceId: input.invoiceId, status: "cancelled" };
}

export interface InvoiceListRow {
  id: string;
  code: string;
  kind: ProductInvoiceDoc["kind"];
  status: ProductInvoiceDoc["status"];
  customerName: string;
  customerPhone: string;
  customerAddress: string | null;
  deviceDetails: string | null;
  dueDate: string | null;
  itemCount: number;
  firstItem: string;
  items: ProductInvoiceDoc["items"];
  subtotalPaise: number;
  discountPaise: number;
  taxableValuePaise: number;
  gstRateBps: number;
  cgstPaise: number;
  sgstPaise: number;
  taxPaise: number;
  totalPaise: number;
  paidPaise: number;
  balancePaise: number;
  paymentStatus: InvoicePaymentStatus;
  paymentMethod: string | null;
  notes: string | null;
  serviceId: string | null;
  repairId: string | null;
  saleCode: string | null;
  warrantyMonths: number | null;
  cancelledReason: string | null;
  business: ProductInvoiceDoc["business"];
  createdBy: string;
  issuedAtMs: number;
  shareToken: string;
  payments: { id: string; kind: InvoicePaymentEntry["kind"]; amountPaise: number; method: string | null; paidAfterPaise: number; note: string | null; byName: string; atMs: number }[];
}

/** Payment history for display; old invoices without history show their received amount as one "earlier" line. */
export function invoicePaymentHistory(d: Pick<ProductInvoiceDoc, "payments" | "paidPaise" | "paymentMethod" | "issuedAt">): InvoiceListRow["payments"] {
  const list = d.payments?.length ? d.payments : d.paidPaise > 0 ? [paymentEntry({ id: "earlier", kind: "earlier", amountPaise: d.paidPaise, method: d.paymentMethod ?? null, paidAfterPaise: d.paidPaise, note: null, by: SYSTEM_ACTOR, atMs: d.issuedAt?.toMillis?.() ?? 0 })] : [];
  return [...list].sort((a, b) => a.atMs - b.atMs).map((p) => ({ id: p.id, kind: p.kind, amountPaise: p.amountPaise, method: p.method, paidAfterPaise: p.paidAfterPaise, note: p.note, byName: p.by?.name ?? "", atMs: p.atMs }));
}

/** Admin / staff with invoices.view: all invoices. Other staff: the invoices they created. */
export async function listInvoices(ctx: CommandContext, input: z.output<typeof listInvoicesSchema>): Promise<{ invoices: InvoiceListRow[]; scope: "all" | "mine" }> {
  const c = need(ctx, ctx.caller?.role === "staff" && !ctx.caller.permissions.includes("invoices.view") ? "invoices.create" : "invoices.view");
  const all = isAdmin(c) || c.permissions.includes("invoices.view");
  const q = all ? invoices().orderBy("issuedAt", "desc").limit(input.limit) : invoices().where("createdBy.uid", "==", c.uid).limit(input.limit);
  const snap = await q.get();
  const rows = snap.docs.map((s) => {
    const d = s.data() as ProductInvoiceDoc;
    return {
      id: s.id,
      code: d.code,
      kind: d.kind,
      status: d.status,
      customerName: d.customerName,
      customerPhone: d.customerPhone,
      customerAddress: d.customerAddress ?? null,
      deviceDetails: d.deviceDetails ?? null,
      dueDate: d.dueDate ?? null,
      itemCount: d.items.length,
      firstItem: [d.items[0]?.brand, d.items[0]?.productName].filter(Boolean).join(" "),
      items: d.items,
      subtotalPaise: d.subtotalPaise,
      discountPaise: d.discountPaise,
      taxableValuePaise: d.taxableValuePaise,
      gstRateBps: d.gstRateBps,
      cgstPaise: d.cgstPaise,
      sgstPaise: d.sgstPaise,
      taxPaise: d.cgstPaise + d.sgstPaise,
      totalPaise: d.totalPaise,
      paidPaise: d.paidPaise,
      balancePaise: d.balancePaise,
      paymentStatus: d.paymentStatus,
      paymentMethod: d.paymentMethod ?? null,
      notes: d.notes ?? null,
      serviceId: d.serviceId ?? null,
      repairId: d.repairId ?? null,
      saleCode: d.saleCode ?? null,
      warrantyMonths: d.warrantyMonths ?? null,
      cancelledReason: d.cancelledReason ?? null,
      business: d.business,
      createdBy: d.createdBy?.name ?? "",
      issuedAtMs: d.issuedAt?.toMillis?.() ?? 0,
      shareToken: d.shareToken,
      payments: invoicePaymentHistory(d),
    };
  });
  rows.sort((a, b) => b.issuedAtMs - a.issuedAtMs);
  return { invoices: rows, scope: all ? "all" : "mine" };
}

/** PDF for signed-in team members (download / print). */
export async function getProductInvoicePdfFor(caller: Caller, invoiceId: string): Promise<{ bytes: Uint8Array; filename: string }> {
  const snap = await invoices().doc(invoiceId).get();
  if (!snap.exists) throw notFound("Invoice");
  const d = snap.data() as ProductInvoiceDoc;
  const ok = isAdmin(caller) || (caller.role === "staff" && (caller.permissions.includes("invoices.view") || caller.permissions.includes("sales.view") || ((caller.permissions.includes("invoices.create") || caller.permissions.includes("sales.create")) && d.createdBy?.uid === caller.uid)));
  if (!ok) throw notFound("Invoice");
  return { bytes: await renderProductInvoicePdf(toPdfInput(d)), filename: `${d.code}.pdf` };
}

/** PDF for the customer's link (from WhatsApp). The token is compared in constant time. */
export async function getSharedInvoicePdf(invoiceId: string, token: string): Promise<{ bytes: Uint8Array; filename: string }> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(invoiceId) || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw notFound("Invoice");
  const snap = await invoices().doc(invoiceId).get();
  const d = snap.exists ? (snap.data() as ProductInvoiceDoc) : null;
  const a = Buffer.from(sha256(token));
  const b = Buffer.from(sha256(d?.shareToken ?? "x"));
  if (!d || !timingSafeEqual(a, b)) throw notFound("Invoice");
  return { bytes: await renderProductInvoicePdf(toPdfInput(d)), filename: `${d.code}.pdf` };
}

/* ----------------------------- refurbished sales ---------------------------- */

export interface RefurbishedSaleDoc {
  id: string;
  code: string;
  status: "completed" | "cancelled";
  listingId: string;
  laptop: { title: string; brand: string; model: string; processor: string | null; ramGb: number | null; storage: string | null; grade: string; warrantyMonths: number };
  customerName: string;
  customerPhone: string;
  listPricePaise: number;
  sellingPricePaise: number;
  discountPaise: number;
  gstRateBps: number;
  totalPaise: number;
  paymentStatus: InvoicePaymentStatus;
  paidPaise: number;
  paymentMethod: string | null;
  invoiceId: string;
  invoiceCode: string;
  notes: string | null;
  soldBy: Actor;
  soldAt: Timestamp;
  clientRequestId: string;
  cancelledReason?: string | null;
}

export async function recordRefurbishedSale(ctx: CommandContext, input: z.output<typeof recordRefurbishedSaleSchema>) {
  const caller = need(ctx, "sales.create");
  const actor = actorOf(ctx);
  const saleRef = sales().doc(deterministicId("rsale", caller.uid, input.clientRequestId));
  const invRef = invoices().doc(deterministicId("pinv-sale", saleRef.id));
  const listingRef = db().collection(COLLECTIONS.refurbishedListings).doc(input.listingId);
  const out = await db().runTransaction(async (tx) => {
    const [existing, listing] = await Promise.all([tx.get(saleRef), tx.get(listingRef)]);
    if (existing.exists) {
      const s = existing.data() as RefurbishedSaleDoc;
      const existingInv = await tx.get(invRef);
      return {
        saleId: s.id,
        code: s.code,
        invoiceId: s.invoiceId,
        invoiceCode: s.invoiceCode,
        totalPaise: s.totalPaise,
        shareToken: (existingInv.get("shareToken") as string) ?? "",
        duplicate: true,
      };
    }
    if (!listing.exists || listing.get("deleted")) throw notFound("Laptop");
    const l = listing.data() as Record<string, unknown>;
    // The check that makes double-selling impossible: inside the same transaction as the write.
    if (l.status === "sold" || l.soldSaleId) throw new AppError("CONFLICT", "This laptop has already been sold.", { rule: "ALREADY_SOLD", expose: true });
    if (l.status !== "available" && l.status !== "reserved") throw new AppError("BUSINESS_RULE", "Only laptops that are available (or reserved) can be sold.", { expose: true });
    const settings = await getSettings(tx);
    const saleNo = await reserveNumber(tx, "refurbishedSale", "SALE");
    const invNo = await reserveNumber(tx, "invoice", settings.numbering.invoice);
    const totals = totalsOrThrow([{ productName: String(l.title), brand: String(l.brand), model: [l.model, l.processor, l.ramGb ? `${l.ramGb} GB RAM` : null, l.storage].filter(Boolean).join(" · "), quantity: 1, unitPricePaise: input.sellingPricePaise, discountPaise: input.discountPaise ?? 0 }], input.gstRateBps);
    const paidPaise = paidOrThrow(input.paymentStatus, totals.totalPaise, input.paidPaise);
    saleNo.commit();
    invNo.commit();
    const warrantyMonths = Number(l.warrantyMonths ?? 0);
    const inv = invoiceDoc(invRef, invNo.code, {
      kind: "refurbished_sale",
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      totals,
      paymentStatus: input.paymentStatus,
      paidPaise,
      paymentMethod: input.paymentMethod ?? null,
      notes: input.notes ?? null,
      saleId: saleRef.id,
      saleCode: saleNo.code,
      listingId: listingRef.id,
      warrantyMonths,
      settings,
      clientRequestId: input.clientRequestId,
      actor,
    });
    const sale: RefurbishedSaleDoc = {
      id: saleRef.id,
      code: saleNo.code,
      status: "completed",
      listingId: listingRef.id,
      laptop: { title: String(l.title), brand: String(l.brand), model: String(l.model), processor: (l.processor as string) ?? null, ramGb: (l.ramGb as number) ?? null, storage: (l.storage as string) ?? null, grade: String(l.grade), warrantyMonths },
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      listPricePaise: Number(l.pricePaise) - Number(l.discountPaise ?? 0),
      sellingPricePaise: input.sellingPricePaise,
      discountPaise: input.discountPaise ?? 0,
      gstRateBps: input.gstRateBps,
      totalPaise: totals.totalPaise,
      paymentStatus: input.paymentStatus,
      paidPaise,
      paymentMethod: paidPaise > 0 ? (input.paymentMethod ?? null) : null,
      invoiceId: invRef.id,
      invoiceCode: invNo.code,
      notes: input.notes ?? null,
      soldBy: actor,
      soldAt: Timestamp.now(),
      clientRequestId: input.clientRequestId,
    };
    tx.create(saleRef, { ...sale, createdAt: FieldValue.serverTimestamp() });
    tx.create(invRef, { ...inv, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    postInvoiceMoney(tx, inv, inv.payments ?? []);
    // Stock updates automatically: the laptop leaves the website at once.
    tx.update(listingRef, { status: "sold", soldSaleId: saleRef.id, soldAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    writeAudit(tx, { action: "refurbished.sale", actor, targetType: "refurbishedSale", targetId: saleRef.id, summary: `${saleNo.code}: ${String(l.title)} → ${input.customerName} · ${totals.totalPaise / 100}`, after: { invoice: invNo.code, paymentStatus: input.paymentStatus }, requestId: ctx.requestId });
    return { saleId: saleRef.id, code: saleNo.code, invoiceId: invRef.id, invoiceCode: invNo.code, totalPaise: totals.totalPaise, shareToken: inv.shareToken, duplicate: false };
  });
  if (!out.duplicate) await storePdf(out.invoiceId);
  return out;
}

export async function cancelRefurbishedSale(ctx: CommandContext, input: z.output<typeof cancelRefurbishedSaleSchema>) {
  const caller = need(ctx, "sales.create");
  if (!isAdmin(caller)) throw forbidden("Only an admin can cancel a sale.");
  const actor = actorOf(ctx);
  const saleRef = sales().doc(input.saleId);
  const result = await db().runTransaction(async (tx) => {
    const snap = await tx.get(saleRef);
    if (!snap.exists) throw notFound("Sale");
    const s = snap.data() as RefurbishedSaleDoc;
    if (s.status === "cancelled") return { invoiceId: s.invoiceId };
    const listingRef = db().collection(COLLECTIONS.refurbishedListings).doc(s.listingId);
    const listing = await tx.get(listingRef);
    const invSnap = await tx.get(invoices().doc(s.invoiceId));
    tx.update(saleRef, { status: "cancelled", cancelledReason: input.reason, cancelledAt: FieldValue.serverTimestamp(), cancelledBy: actor });
    tx.update(invoices().doc(s.invoiceId), { status: "cancelled", cancelledReason: `Sale ${s.code} cancelled: ${input.reason}`, pdfPath: null, updatedAt: FieldValue.serverTimestamp() });
    if (invSnap.exists && invSnap.get("status") !== "cancelled" && ((invSnap.get("paidPaise") as number) ?? 0) > 0) {
      const inv = invSnap.data() as ProductInvoiceDoc;
      postMoney(tx, invoiceCancelMoneyEntry({ ...inv, id: invSnap.id }, actor, Date.now()));
    }
    // Back in stock (unless the listing was deleted meanwhile).
    if (listing.exists && listing.get("soldSaleId") === s.id) tx.update(listingRef, { status: listing.get("deleted") ? "hidden" : "available", soldSaleId: null, soldAt: null, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    writeAudit(tx, { action: "refurbished.sale_cancel", actor, targetType: "refurbishedSale", targetId: s.id, summary: `Cancelled ${s.code} (${s.laptop.title})`, reason: input.reason, requestId: ctx.requestId });
    return { invoiceId: s.invoiceId };
  });
  await storePdf(result.invoiceId);
  return { saleId: input.saleId, status: "cancelled" };
}

export async function listRefurbishedSales(ctx: CommandContext) {
  need(ctx, ctx.caller?.role === "staff" && !ctx.caller.permissions.includes("sales.view") ? "sales.create" : "sales.view");
  const snap = await sales().orderBy("soldAt", "desc").limit(300).get();
  const invoiceRefs = snap.docs.map((d) => invoices().doc(String(d.get("invoiceId"))));
  const invs = invoiceRefs.length ? await db().getAll(...invoiceRefs) : [];
  const invMap = new Map(invs.filter((s) => s.exists).map((s) => [s.id, s.data() as ProductInvoiceDoc]));
  return {
    sales: snap.docs.map((d) => {
      const s = d.data() as RefurbishedSaleDoc;
      const inv = invMap.get(s.invoiceId);
      return {
        ...s,
        soldAtMs: s.soldAt?.toMillis?.() ?? 0,
        soldAt: undefined,
        shareToken: inv?.shareToken ?? "",
      };
    }),
  };
}

export async function getInvoiceShare(ctx: CommandContext, input: z.output<typeof invoiceRefSchema>) {
  const c = ctx.caller;
  if (!c) throw forbidden();
  const snap = await invoices().doc(input.invoiceId).get();
  if (!snap.exists) throw notFound("Invoice");
  const d = snap.data() as ProductInvoiceDoc;
  const ok = isAdmin(c) || (c.role === "staff" && (c.permissions.includes("invoices.view") || c.permissions.includes("sales.view") || d.createdBy?.uid === c.uid));
  if (!ok) throw notFound("Invoice");
  return summary(d, false);
}


