import type { createCustomerSchema, customerHistorySchema, customerSearchSchema, listCustomersSchema, updateCustomerSchema, z } from "@lsc/validation";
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
      if ((c as { deletedAt?: unknown }).deletedAt) continue;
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
    customer: { id: snap.id, code: c.code, name: c.name, phone: c.phone, email: c.email ?? null, notes: c.notes ?? null, repairs: c.stats?.services ?? 0, createdAtMs: ms((c as { createdAt?: unknown }).createdAt) },
    repairs,
    invoices,
    invoiceBalancePaise,
  };
}

/** Newest customers for the Customers page (search covers everyone else). */
export async function listCustomers(ctx: CommandContext, input: z.output<typeof listCustomersSchema>): Promise<{ customers: CustomerSearchRow[] }> {
  canFindCustomers(ctx);
  const snap = await db().collection(COLLECTIONS.customerProfiles).orderBy("createdAt", "desc").limit(input.limit).get();
  return {
    customers: snap.docs.filter((d) => !d.get("deletedAt")).map((d) => {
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
