import type { archiveCustomerSchema, deleteCustomerSchema, restoreCustomerSchema, createCustomerSchema, customerHistorySchema, customerSearchSchema, listCustomersSchema, updateCustomerSchema, z } from "@lsc/validation";
import { writeAudit } from "../audit";
import { actorOf } from "../context";
import { AppError } from "../errors";
import type { CommandContext } from "../context";
import { forbidden, notFound } from "../errors";
import { COLLECTIONS, type Locale } from "@lsc/constants";
import type { CustomerProfile } from "@lsc/shared-types";
import { FieldValue, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { bumpSummary, inc } from "../aggregates";
import { db } from "../firebase";
import { reserveNumber } from "../ids";
import { newCustomerProfile } from "./users";

export interface CustomerResolution {
  ref: DocumentReference;
  existing: CustomerProfile | null;
  number: Awaited<ReturnType<typeof reserveNumber>> | null;
}

/** READ phase: find the customer by verified/normalized phone, or reserve a new customer number. */
export async function resolveCustomer(tx: Transaction, phone: string): Promise<CustomerResolution> {
  const q = await tx.get(db().collection(COLLECTIONS.customerProfiles).where("phone", "==", phone).limit(1));
  if (!q.empty) return { ref: q.docs[0]!.ref, existing: q.docs[0]!.data() as CustomerProfile, number: null };
  return { ref: db().collection(COLLECTIONS.customerProfiles).doc(), existing: null, number: await reserveNumber(tx, "customer", "CUS") };
}

/**
 * WRITE phase: create the customer if new; record consent (never re-grants after an opt-out unless
 * the customer explicitly opts in again); bump counters.
 */
export function upsertCustomer(
  tx: Transaction,
  r: CustomerResolution,
  c: { name: string; phone: string; email?: string | null; locale: Locale; consent: boolean; consentSource: string; notes?: string | null },
  counters: { bookings?: number; services?: number } = {},
): { id: string; name: string; locale: Locale; consentGranted: boolean } {
  const stats: Record<string, unknown> = {};
  if (counters.bookings) stats["stats.bookings"] = FieldValue.increment(counters.bookings);
  if (counters.services) stats["stats.services"] = FieldValue.increment(counters.services);
  if (!r.existing) {
    r.number!.commit();
    const doc = newCustomerProfile(r.ref.id, r.number!.code, { name: c.name, phone: c.phone, email: c.email ?? null, locale: c.locale, consent: c.consent, source: c.consentSource });
    doc.stats = { bookings: counters.bookings ?? 0, services: counters.services ?? 0, totalPaidPaise: 0 };
    if (c.notes) doc.notes = c.notes as never;
    tx.create(r.ref, doc);
    bumpSummary(tx, { totals: { customers: inc(1) } });
    return { id: r.ref.id, name: c.name, locale: c.locale, consentGranted: c.consent };
  }
  const patch: Record<string, unknown> = { ...stats, updatedAt: FieldValue.serverTimestamp() };
  if (c.email && !r.existing.email) patch.email = c.email;
  const optedOut = r.existing.whatsapp?.optedOut ?? false;
  if (c.consent && !optedOut && r.existing.whatsapp?.consent !== "granted") {
    patch["whatsapp.consent"] = "granted";
    patch["whatsapp.source"] = c.consentSource;
    patch["whatsapp.updatedAt"] = FieldValue.serverTimestamp();
  }
  // A returning customer who was archived is reactivated (same record, no duplicate).
  if (r.existing.archived) {
    patch.archived = false;
    patch.archivedReason = null;
  }
  tx.update(r.ref, patch);
  const consentGranted = !optedOut && (r.existing.whatsapp?.consent === "granted" || c.consent);
  return { id: r.ref.id, name: r.existing.name, locale: r.existing.preferredLocale ?? c.locale, consentGranted };
}

/* ------------------------------ customer search ----------------------------- */


export interface CustomerSearchRow {
  id: string;
  code: string;
  name: string;
  phone: string;
  repairs: number;
}

function canFindCustomers(ctx: CommandContext) {
  const c = ctx.caller;
  if (!c) throw forbidden();
  if (c.role === "admin") return;
  if (c.role === "staff" && (c.permissions.includes("customers.view") || c.permissions.includes("services.create") || c.permissions.includes("invoices.create"))) return;
  throw forbidden();
}

const titleCase = (v: string) => v.replace(/\b\p{L}/gu, (m) => m.toUpperCase());

/**
 * Find existing customers before creating a repair or invoice, so the same person is not saved
 * twice. Matches: customer ID (CUS-…), mobile number (start of the number) or name (start of the
 * name). Small, indexed queries only (at most ~30 documents read per search).
 */
export async function searchCustomers(ctx: CommandContext, input: z.output<typeof customerSearchSchema>): Promise<{ customers: CustomerSearchRow[] }> {
  canFindCustomers(ctx);
  const col = db().collection(COLLECTIONS.customerProfiles);
  const q = input.q.trim();
  const digits = q.replace(/\D/g, "");
  const queries = [];
  if (/^[a-z]{2,5}-?\d+$/i.test(q)) queries.push(col.where("code", "==", q.toUpperCase()).limit(5));
  if (digits.length >= 4 && digits.length === q.replace(/[\s+-]/g, "").length) {
    // "+91 98765…" or "91 98765…" (12 digits) → drop the country code; plain digits are the local number.
    const local = digits.length > 10 ? digits.slice(-10) : q.startsWith("+") && digits.startsWith("91") ? digits.slice(2) : digits;
    const prefix = `+91${local}`;
    queries.push(col.where("phone", ">=", prefix).where("phone", "<=", `${prefix}`).limit(10));
  } else if (q.length >= 2) {
    const variants = [...new Set([q, titleCase(q.toLowerCase()), q.toUpperCase(), q.toLowerCase()])];
    for (const v of variants) queries.push(col.where("name", ">=", v).where("name", "<=", `${v}`).limit(8));
  }
  const snaps = await Promise.all(queries.map((x) => x.get()));
  const seen = new Map<string, CustomerSearchRow>();
  for (const snap of snaps) {
    for (const d of snap.docs) {
      const c = d.data() as CustomerProfile;
      if ((c as { deletedAt?: unknown }).deletedAt || c.archived) continue;
      if (!seen.has(d.id)) seen.set(d.id, { id: d.id, code: c.code, name: c.name, phone: c.phone, repairs: c.stats?.services ?? 0 });
    }
  }
  return { customers: [...seen.values()].slice(0, 10) };
}

/** Full customer profile: contact details, repairs, invoices (counter and repair invoices) and what is still unpaid. */
export async function getCustomerHistory(ctx: CommandContext, input: z.output<typeof customerHistorySchema>) {
  canFindCustomers(ctx);
  const snap = await db().collection(COLLECTIONS.customerProfiles).doc(input.customerId).get();
  if (!snap.exists || snap.get("deletedAt")) throw notFound("Customer");
  const c = snap.data() as CustomerProfile;
  const [jobs, invs, repairInvs] = await Promise.all([
    db().collection(COLLECTIONS.serviceJobs).where("customerId", "==", snap.id).limit(30).get(),
    db().collection("productInvoices").where("customerPhone", "==", c.phone).limit(30).get(),
    db().collection(COLLECTIONS.invoices).where("customerId", "==", snap.id).limit(30).get(),
  ]);
  const ms = (v: unknown) => (v as { toMillis?: () => number } | null)?.toMillis?.() ?? 0;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const repairs = jobs.docs
    .filter((d) => !d.get("deleted"))
    .map((d) => ({
      serviceId: d.id,
      repairId: (d.get("repairId") as string | null) ?? (d.get("code") as string),
      laptop: `${d.get("laptop.brand") ?? ""} ${d.get("laptop.model") ?? ""}`.trim(),
      status: d.get("status") as string,
      chargesPaise: num(d.get("finance.chargesTotalPaise")),
      paidPaise: num(d.get("finance.netPaidPaise")),
      atMs: ms(d.get("createdAt")),
    }))
    .sort((a, b) => b.atMs - a.atMs)
    .slice(0, 20);
  const invoices = [
    ...invs.docs.filter((d) => d.get("status") !== "cancelled").map((d) => ({ invoiceId: d.id, kind: "counter" as const, code: d.get("code") as string, totalPaise: num(d.get("totalPaise")), paidPaise: num(d.get("paidPaise")), balancePaise: Math.max(0, num(d.get("totalPaise")) - num(d.get("paidPaise"))), atMs: ms(d.get("issuedAt")) })),
    ...repairInvs.docs.filter((d) => d.get("status") !== "cancelled" && d.get("status") !== "CANCELLED").map((d) => ({ invoiceId: d.id, kind: "repair" as const, code: d.get("code") as string, totalPaise: num(d.get("totalPaise")), paidPaise: num(d.get("paidPaise")), balancePaise: Math.max(0, num(d.get("balancePaise"))), atMs: ms(d.get("issuedAt")) })),
  ]
    .sort((a, b) => b.atMs - a.atMs)
    .slice(0, 20);
  const invoiceBalancePaise = invoices.reduce((sum, i) => sum + i.balancePaise, 0);
  return {
    customer: { id: snap.id, code: c.code, name: c.name, phone: c.phone, email: c.email ?? null, notes: c.notes ?? null, repairs: c.stats?.services ?? 0, createdAtMs: ms((c as { createdAt?: unknown }).createdAt), archived: c.archived === true, archivedReason: c.archivedReason ?? null },
    repairs,
    invoices,
    invoiceBalancePaise,
  };
}

/** Newest customers for the Customers page (search covers everyone else). */
export async function listCustomers(ctx: CommandContext, input: z.output<typeof listCustomersSchema>): Promise<{ customers: CustomerSearchRow[] }> {
  canFindCustomers(ctx);
  const base = db().collection(COLLECTIONS.customerProfiles);
  // Archived list: only archived customers. Active list: newest, archived ones skipped (fetch a few extra).
  const snap = input.archived ? await base.where("archived", "==", true).limit(input.limit).get() : await base.orderBy("createdAt", "desc").limit(input.limit + 20).get();
  return {
    customers: snap.docs.filter((d) => !d.get("deletedAt") && (input.archived ? true : !d.get("archived"))).slice(0, input.limit).map((d) => {
      const c = d.data() as CustomerProfile;
      return { id: d.id, code: c.code, name: c.name, phone: c.phone, repairs: c.stats?.services ?? 0 };
    }),
  };
}

/**
 * Add a customer. The mobile number is unique: if it is already saved, the existing customer is
 * returned (duplicate: true) and nothing new is created. Runs in one transaction.
 */
export async function createCustomer(ctx: CommandContext, input: z.output<typeof createCustomerSchema>) {
  canFindCustomers(ctx);
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const r = await resolveCustomer(tx, input.phone);
    if (r.existing) return { customerId: r.ref.id, code: r.existing.code, name: r.existing.name, duplicate: true };
    const c = upsertCustomer(tx, r, { name: input.name, phone: input.phone, email: input.email ? input.email.toLowerCase() : null, locale: "en", consent: false, consentSource: "customers_page", notes: input.notes ?? null });
    writeAudit(tx, { action: "customer.create", actor, targetType: "customer", targetId: c.id, summary: `Added customer ${input.name}`, requestId: ctx.requestId });
    return { customerId: c.id, code: r.number!.code, name: c.name, duplicate: false };
  });
}

/** Edit name, email and notes. Only an admin may change the mobile number, and never to one another customer has. */
export async function updateCustomer(ctx: CommandContext, input: z.output<typeof updateCustomerSchema>) {
  canFindCustomers(ctx);
  const caller = ctx.caller!;
  const actor = actorOf(ctx);
  const ref = db().collection(COLLECTIONS.customerProfiles).doc(input.customerId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("deletedAt")) throw notFound("Customer");
    const before = snap.data() as CustomerProfile;
    const patch: Record<string, unknown> = { name: input.name, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid };
    if (input.email !== undefined) patch.email = input.email ? input.email.toLowerCase() : null;
    if (input.notes !== undefined) patch.notes = input.notes ?? null;
    if (input.phone && input.phone !== before.phone) {
      if (caller.role !== "admin") throw forbidden("Only an admin can change a customer's mobile number.");
      const clash = await tx.get(db().collection(COLLECTIONS.customerProfiles).where("phone", "==", input.phone).limit(1));
      if (!clash.empty && clash.docs[0]!.id !== ref.id) throw new AppError("CONFLICT", "Another customer already has this mobile number.", { expose: true, fieldErrors: { phone: ["Another customer already has this mobile number."] } });
      patch.phone = input.phone;
    }
    tx.update(ref, patch);
    writeAudit(tx, {
      action: "customer.update",
      actor,
      targetType: "customer",
      targetId: ref.id,
      summary: `Updated customer ${input.name}`,
      before: { name: before.name, email: before.email ?? null, phone: before.phone, notes: before.notes ?? null },
      after: { name: input.name, email: patch.email ?? before.email ?? null, phone: patch.phone ?? before.phone, notes: patch.notes ?? before.notes ?? null },
      requestId: ctx.requestId,
    });
    return { customerId: ref.id };
  });
}

/* ------------------------- archive / reactivate / delete ------------------------ */

function canManageCustomers(ctx: CommandContext) {
  const c = ctx.caller;
  if (c?.role === "admin") return;
  if (c?.role === "staff" && c.permissions.includes("customers.manage")) return;
  throw forbidden("You don't have permission to archive customers.");
}

/** What is linked to a customer (repairs, bookings, invoices, payments, sign-in account). */
async function linkedRecords(customerId: string, phone: string, uid: string | null) {
  const one = (q: FirebaseFirestore.Query) => q.limit(1).get().then((s) => s.size);
  const [repairs, bookings, invoices, counterInvoices, payments] = await Promise.all([
    one(db().collection(COLLECTIONS.serviceJobs).where("customerId", "==", customerId)),
    one(db().collection(COLLECTIONS.bookings).where("customerId", "==", customerId)),
    one(db().collection(COLLECTIONS.invoices).where("customerId", "==", customerId)),
    one(db().collection("productInvoices").where("customerPhone", "==", phone)),
    one(db().collection(COLLECTIONS.payments).where("customerId", "==", customerId)),
  ]);
  const list: string[] = [];
  if (repairs) list.push("repairs");
  if (bookings) list.push("bookings");
  if (invoices || counterInvoices) list.push("invoices");
  if (payments) list.push("payments");
  if (uid) list.push("a customer login");
  return list;
}

/** Hide a customer from lists and search. Nothing is removed; their repairs, invoices and payments stay. */
export async function archiveCustomer(ctx: CommandContext, input: z.output<typeof archiveCustomerSchema>) {
  canManageCustomers(ctx);
  const actor = actorOf(ctx);
  const ref = db().collection(COLLECTIONS.customerProfiles).doc(input.customerId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("deletedAt")) throw notFound("Customer");
    if (snap.get("archived") === true) return { customerId: ref.id, archived: true };
    tx.update(ref, { archived: true, archivedReason: input.reason, archivedAt: FieldValue.serverTimestamp(), archivedBy: actor.uid, updatedAt: FieldValue.serverTimestamp() });
    writeAudit(tx, { action: "customer.archive", actor, targetType: "customer", targetId: ref.id, summary: `Archived customer ${snap.get("name")}: ${input.reason}`, requestId: ctx.requestId });
    return { customerId: ref.id, archived: true };
  });
}

export async function restoreCustomer(ctx: CommandContext, input: z.output<typeof restoreCustomerSchema>) {
  canManageCustomers(ctx);
  const actor = actorOf(ctx);
  const ref = db().collection(COLLECTIONS.customerProfiles).doc(input.customerId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("deletedAt")) throw notFound("Customer");
    if (snap.get("archived") !== true) return { customerId: ref.id, archived: false };
    tx.update(ref, { archived: false, archivedReason: null, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    writeAudit(tx, { action: "customer.restore", actor, targetType: "customer", targetId: ref.id, summary: `Reactivated customer ${snap.get("name")}`, requestId: ctx.requestId });
    return { customerId: ref.id, archived: false };
  });
}

/**
 * Admin only. Permanently delete a customer record that has NOTHING linked to it (e.g. added by
 * mistake). If any repair, booking, invoice, payment or login exists, this is refused — archive instead.
 */
export async function deleteCustomer(ctx: CommandContext, input: z.output<typeof deleteCustomerSchema>) {
  if (ctx.caller?.role !== "admin") throw forbidden("Only the admin can permanently delete a customer.");
  const actor = actorOf(ctx);
  const ref = db().collection(COLLECTIONS.customerProfiles).doc(input.customerId);
  const first = await ref.get();
  if (!first.exists || first.get("deletedAt")) throw notFound("Customer");
  const c = first.data() as CustomerProfile;
  const linked = await linkedRecords(ref.id, c.phone, c.uid ?? null);
  if (linked.length) {
    throw new AppError("BUSINESS_RULE", `This customer has ${linked.join(", ")}, so they can't be deleted. Archive them instead — their history is kept.`, { expose: true, rule: "CUSTOMER_HAS_RECORDS" });
  }
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Customer");
    tx.delete(ref);
    writeAudit(tx, { action: "customer.delete", actor, targetType: "customer", targetId: ref.id, summary: `Deleted customer ${c.name} (${c.code}) with no records: ${input.reason}`, before: { name: c.name, phone: c.phone, code: c.code, email: c.email ?? null }, requestId: ctx.requestId });
    return { customerId: ref.id, deleted: true };
  });
}

/** Whether delete is possible (no linked records) — used to show Delete or only Archive. */
export async function getCustomerLinks(ctx: CommandContext, input: z.output<typeof restoreCustomerSchema>) {
  canFindCustomers(ctx);
  const snap = await db().collection(COLLECTIONS.customerProfiles).doc(input.customerId).get();
  if (!snap.exists) throw notFound("Customer");
  const c = snap.data() as CustomerProfile;
  const linked = await linkedRecords(snap.id, c.phone, c.uid ?? null);
  return { linked, canDelete: linked.length === 0 };
}
