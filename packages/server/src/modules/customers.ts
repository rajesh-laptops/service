import type { customerHistorySchema, customerSearchSchema, z } from "@lsc/validation";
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
  c: { name: string; phone: string; email?: string | null; locale: Locale; consent: boolean; consentSource: string },
  counters: { bookings?: number; services?: number } = {},
): { id: string; name: string; locale: Locale; consentGranted: boolean } {
  const stats: Record<string, unknown> = {};
  if (counters.bookings) stats["stats.bookings"] = FieldValue.increment(counters.bookings);
  if (counters.services) stats["stats.services"] = FieldValue.increment(counters.services);
  if (!r.existing) {
    r.number!.commit();
    const doc = newCustomerProfile(r.ref.id, r.number!.code, { name: c.name, phone: c.phone, email: c.email ?? null, locale: c.locale, consent: c.consent, source: c.consentSource });
    doc.stats = { bookings: counters.bookings ?? 0, services: counters.services ?? 0, totalPaidPaise: 0 };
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

/** Recent repairs and invoices of one customer, shown before creating a new order for them. */
export async function getCustomerHistory(ctx: CommandContext, input: z.output<typeof customerHistorySchema>) {
  canFindCustomers(ctx);
  const snap = await db().collection(COLLECTIONS.customerProfiles).doc(input.customerId).get();
  if (!snap.exists) throw notFound("Customer");
  const c = snap.data() as CustomerProfile;
  const [jobs, invs] = await Promise.all([
    db().collection(COLLECTIONS.serviceJobs).where("customerId", "==", snap.id).limit(20).get(),
    db().collection("productInvoices").where("customerPhone", "==", c.phone).limit(20).get(),
  ]);
  const ms = (v: unknown) => (v as { toMillis?: () => number } | null)?.toMillis?.() ?? 0;
  const repairs = jobs.docs
    .filter((d) => !d.get("deleted"))
    .map((d) => ({ serviceId: d.id, repairId: (d.get("repairId") as string | null) ?? (d.get("code") as string), laptop: `${d.get("laptop.brand") ?? ""} ${d.get("laptop.model") ?? ""}`.trim(), status: d.get("status") as string, atMs: ms(d.get("createdAt")) }))
    .sort((a, b) => b.atMs - a.atMs)
    .slice(0, 5);
  const invoices = invs.docs
    .filter((d) => d.get("status") !== "cancelled")
    .map((d) => ({ invoiceId: d.id, code: d.get("code") as string, totalPaise: (d.get("totalPaise") as number) ?? 0, balancePaise: (d.get("balancePaise") as number) ?? 0, atMs: ms(d.get("issuedAt")) }))
    .sort((a, b) => b.atMs - a.atMs)
    .slice(0, 5);
  const due = invs.docs.filter((d) => d.get("status") !== "cancelled").reduce((sum, d) => sum + Math.max(0, (d.get("balancePaise") as number) ?? 0), 0);
  return { customer: { id: snap.id, code: c.code, name: c.name, phone: c.phone, repairs: c.stats?.services ?? 0 }, repairs, invoices, invoiceBalancePaise: due };
}
