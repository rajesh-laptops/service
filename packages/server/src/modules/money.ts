/**
 * Money records (income & expenses) — one server-written ledger, `moneyTransactions`.
 *
 * Rules:
 *  - Income = money actually received. Each payment (advance, part, final) is its own entry, written in
 *    the SAME transaction as the payment, under a deterministic id, so it can never be counted twice.
 *  - Refunds, admin corrections and cancelled invoices are separate negative entries; nothing is edited.
 *  - Unpaid invoice balances are never income; they are shown as "Pending customer payments".
 *  - Expenses come from saved expenses and from stock purchases with a cost. A removed expense is
 *    voided (kept for history), never deleted.
 *  - Net profit = income − expenses.
 */
import type { getMoneySummarySchema, z } from "@lsc/validation";
import { COLLECTIONS } from "@lsc/constants";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, SYSTEM_ACTOR, type CommandContext } from "../context";
import { forbidden } from "../errors";
import { db } from "../firebase";
import { businessDateKey } from "../time";

export const MONEY_TRANSACTIONS = "moneyTransactions";
const col = () => db().collection(MONEY_TRANSACTIONS);

type Actor = ReturnType<typeof actorOf>;

export interface MoneyEntry {
  id: string;
  /** income: money in; refund: money returned / reversed (negative); expense: money spent. */
  kind: "income" | "refund" | "expense";
  /** Positive amount. */
  amountPaise: number;
  /** + for income, − for refunds and expenses. */
  signedPaise: number;
  method: string | null;
  /** YYYY-MM-DD in India time. */
  date: string;
  atMs: number;
  /** advance | payment | final | correction | refund | reversal | cancelled | expense | purchase */
  detail: string;
  source: "invoice" | "repair" | "expense" | "purchase";
  sourceId: string;
  customerName: string | null;
  invoiceId: string | null;
  invoiceCode: string | null;
  serviceId: string | null;
  repairId: string | null;
  category: string | null;
  vendor: string | null;
  title: string | null;
  voided: boolean;
  createdBy: Actor;
}

export function moneyEntry(e: Omit<MoneyEntry, "signedPaise" | "date" | "voided" | "amountPaise"> & { amountPaise: number; date?: string; voided?: boolean }): MoneyEntry {
  const amount = Math.abs(Math.round(e.amountPaise));
  const signed = e.kind === "income" ? amount : -amount;
  return { ...e, amountPaise: amount, signedPaise: signed, date: e.date ?? businessDateKey(new Date(e.atMs)), voided: e.voided ?? false };
}

/** Write inside the caller's transaction. Same id ⇒ same record, so retries never duplicate. */
export function postMoney(tx: Transaction, e: MoneyEntry): void {
  if (e.amountPaise <= 0) return;
  tx.set(col().doc(e.id), { ...e, createdAt: FieldValue.serverTimestamp() });
}

/** Ledger entry for one invoice payment-history line (ids follow the invoice's entry ids). */
export function invoiceMoneyEntry(
  inv: { id: string; code: string; customerName: string; serviceId?: string | null; repairId?: string | null; totalPaise: number },
  p: { id: string; kind: string; amountPaise: number; method: string | null; paidAfterPaise: number; atMs: number; by: Actor },
): MoneyEntry {
  const income = p.amountPaise > 0;
  const detail = !income ? "correction" : p.kind === "advance" ? "advance" : p.paidAfterPaise >= inv.totalPaise ? "final" : "payment";
  return moneyEntry({
    id: `inv_${inv.id}_${p.id}`,
    kind: income ? "income" : "refund",
    amountPaise: p.amountPaise,
    method: p.method,
    atMs: p.atMs,
    detail,
    source: "invoice",
    sourceId: inv.id,
    customerName: inv.customerName,
    invoiceId: inv.id,
    invoiceCode: inv.code,
    serviceId: inv.serviceId ?? null,
    repairId: inv.repairId ?? null,
    category: null,
    vendor: null,
    title: null,
    createdBy: p.by,
  });
}

/** A cancelled invoice that had money on it: the received amount is reversed (one entry per invoice). */
export function invoiceCancelMoneyEntry(inv: { id: string; code: string; customerName: string; serviceId?: string | null; repairId?: string | null; paidPaise: number }, actor: Actor, atMs: number): MoneyEntry {
  return moneyEntry({
    id: `inv_${inv.id}_cancel`,
    kind: "refund",
    amountPaise: inv.paidPaise,
    method: null,
    atMs,
    detail: "cancelled",
    source: "invoice",
    sourceId: inv.id,
    customerName: inv.customerName,
    invoiceId: inv.id,
    invoiceCode: inv.code,
    serviceId: inv.serviceId ?? null,
    repairId: inv.repairId ?? null,
    category: null,
    vendor: null,
    title: null,
    createdBy: actor,
  });
}

/** Repair payment ledger (payments collection): PAYMENT is income; REFUND / REVERSAL are negative. */
export function repairPaymentMoneyEntry(
  p: { id: string; type: string; amountPaise: number; method: string | null; atMs: number },
  job: { id: string; customerName: string; repairId?: string | null; code: string; finance?: { invoiceId?: string | null; invoiceCode?: string | null } },
  actor: Actor,
): MoneyEntry {
  const income = p.type === "PAYMENT";
  return moneyEntry({
    id: `rep_${p.id}`,
    kind: income ? "income" : "refund",
    amountPaise: p.amountPaise,
    method: p.method,
    atMs: p.atMs,
    detail: income ? "payment" : p.type === "REFUND" ? "refund" : "reversal",
    source: "repair",
    sourceId: p.id,
    customerName: job.customerName,
    invoiceId: job.finance?.invoiceId ?? null,
    invoiceCode: job.finance?.invoiceCode ?? null,
    serviceId: job.id,
    repairId: job.repairId ?? job.code,
    category: null,
    vendor: null,
    title: null,
    createdBy: actor,
  });
}

export function expenseMoneyEntry(e: { id: string; date: string; category: string; title: string; amountPaise: number; method: string | null; vendor: string | null; voided?: boolean; atMs: number }, actor: Actor, source: "expense" | "purchase" = "expense"): MoneyEntry {
  return moneyEntry({
    id: `${source === "expense" ? "exp" : "stk"}_${e.id}`,
    kind: "expense",
    amountPaise: e.amountPaise,
    method: e.method,
    date: e.date,
    atMs: e.atMs,
    detail: source,
    source,
    sourceId: e.id,
    customerName: null,
    invoiceId: null,
    invoiceCode: null,
    serviceId: null,
    repairId: null,
    category: e.category,
    vendor: e.vendor,
    title: e.title,
    voided: e.voided ?? false,
    createdBy: actor,
  });
}

/* --------------------------------- summary --------------------------------- */

function canSeeMoney(ctx: CommandContext) {
  const c = ctx.caller;
  if (c?.role === "admin") return;
  if (c?.role === "staff" && c.permissions.includes("payments.view")) return;
  throw forbidden("Only the admin can see the money summary.");
}

const ms = (v: unknown) => (v as { toMillis?: () => number } | null)?.toMillis?.() ?? 0;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export interface MoneySummary {
  from: string;
  to: string;
  incomePaise: number;
  refundsPaise: number;
  expensesPaise: number;
  netProfitPaise: number;
  pendingPaise: number;
  pendingCount: number;
  daily: { date: string; incomePaise: number; expensesPaise: number; netPaise: number }[];
  monthly: { month: string; incomePaise: number; expensesPaise: number; netPaise: number }[];
  history: (Omit<MoneyEntry, "createdBy"> & { byName: string })[];
  checkedAtMs: number;
}

/**
 * Income, expenses, net profit and pending customer payments for a date range, with date-wise and
 * monthly totals and the payment history. Income uses actual payment entries, never invoice totals.
 */
export async function getMoneySummary(ctx: CommandContext, input: z.output<typeof getMoneySummarySchema>): Promise<MoneySummary> {
  canSeeMoney(ctx);
  const snap = await col().where("date", ">=", input.from).where("date", "<=", input.to).limit(10_000).get();
  const entries = snap.docs.map((d) => d.data() as MoneyEntry).filter((e) => !e.voided);
  let income = 0;
  let refunds = 0;
  let expenses = 0;
  const day = new Map<string, { incomePaise: number; expensesPaise: number }>();
  const month = new Map<string, { incomePaise: number; expensesPaise: number }>();
  for (const e of entries) {
    const d = day.get(e.date) ?? { incomePaise: 0, expensesPaise: 0 };
    const m = month.get(e.date.slice(0, 7)) ?? { incomePaise: 0, expensesPaise: 0 };
    if (e.kind === "expense") {
      expenses += e.amountPaise;
      d.expensesPaise += e.amountPaise;
      m.expensesPaise += e.amountPaise;
    } else {
      if (e.kind === "income") income += e.amountPaise;
      else refunds += e.amountPaise;
      d.incomePaise += e.signedPaise;
      m.incomePaise += e.signedPaise;
    }
    day.set(e.date, d);
    month.set(e.date.slice(0, 7), m);
  }
  const net = (x: { incomePaise: number; expensesPaise: number }) => x.incomePaise - x.expensesPaise;

  // Pending: unpaid balances on invoices, plus repairs with charges not covered by a linked invoice.
  const [openInvoices, linkedInvoices, jobs] = await Promise.all([
    db().collection("productInvoices").where("balancePaise", ">", 0).limit(2000).get(),
    db().collection("productInvoices").where("serviceId", "!=", null).limit(5000).get().catch(() => null),
    db().collection(COLLECTIONS.serviceJobs).where("status", "in", ["READY_FOR_COLLECTION", "PAYMENT_PENDING", "PARTIALLY_PAID", "DELIVERED", "WARRANTY_ACTIVE", "CLOSED"]).limit(3000).get(),
  ]);
  let pending = 0;
  let pendingCount = 0;
  for (const d of openInvoices.docs) {
    if (d.get("status") === "cancelled") continue;
    const bal = Math.max(0, num(d.get("totalPaise")) - num(d.get("paidPaise")));
    if (bal > 0) {
      pending += bal;
      pendingCount += 1;
    }
  }
  const invoiced = new Set((linkedInvoices?.docs ?? []).filter((d) => d.get("status") !== "cancelled").map((d) => String(d.get("serviceId"))));
  for (const d of jobs.docs) {
    if (d.get("deleted") || d.get("dealerId") || invoiced.has(d.id)) continue;
    const bal = num(d.get("finance.chargesTotalPaise")) - num(d.get("finance.netPaidPaise"));
    if (bal > 0) {
      pending += bal;
      pendingCount += 1;
    }
  }

  const history = entries
    .sort((a, b) => b.atMs - a.atMs)
    .slice(0, 300)
    .map(({ createdBy, ...rest }) => ({ ...rest, byName: createdBy?.name ?? "" }));
  return {
    from: input.from,
    to: input.to,
    incomePaise: income - refunds,
    refundsPaise: refunds,
    expensesPaise: expenses,
    netProfitPaise: income - refunds - expenses,
    pendingPaise: pending,
    pendingCount,
    daily: [...day.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([date, v]) => ({ date, ...v, netPaise: net(v) })),
    monthly: [...month.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([m, v]) => ({ month: m, ...v, netPaise: net(v) })),
    history,
    checkedAtMs: Date.now(),
  };
}

/* ------------------------- one-time sync of old records ------------------------ */

/**
 * Admin: add money records for payments and expenses saved before this ledger existed. Uses the same
 * deterministic ids as live posting, so running it again (or after new payments) never duplicates.
 */
export async function syncMoneyRecords(ctx: CommandContext) {
  if (ctx.caller?.role !== "admin") throw forbidden("Only an admin can do this.");
  const actor = actorOf(ctx);
  const [payments, invoices, expenses, stock] = await Promise.all([
    db().collection(COLLECTIONS.payments).limit(10_000).get(),
    db().collection("productInvoices").limit(10_000).get(),
    db().collection(COLLECTIONS.expenses).limit(10_000).get(),
    db().collection(COLLECTIONS.inventoryTransactions).where("type", "==", "STOCK_IN").limit(10_000).get(),
  ]);
  const out: MoneyEntry[] = [];
  const jobIds = [...new Set(payments.docs.map((d) => String(d.get("serviceId") ?? "")).filter(Boolean))];
  const jobRefs = jobIds.map((id) => db().collection(COLLECTIONS.serviceJobs).doc(id));
  const jobSnaps = jobRefs.length ? await db().getAll(...jobRefs) : [];
  const jobs = new Map(jobSnaps.filter((s) => s.exists).map((s) => [s.id, s.data() as { customerName: string; repairId?: string | null; code: string; finance?: { invoiceId?: string | null; invoiceCode?: string | null } }]));
  for (const d of payments.docs) {
    const p = d.data();
    if (p.status && p.status !== "COMPLETED") continue;
    const job = jobs.get(String(p.serviceId));
    out.push(repairPaymentMoneyEntry({ id: d.id, type: String(p.type), amountPaise: num(p.amountPaise), method: (p.method as string) ?? null, atMs: ms(p.createdAt) || Date.now() }, { id: String(p.serviceId), customerName: job?.customerName ?? "", repairId: job?.repairId ?? null, code: job?.code ?? String(p.serviceCode ?? ""), finance: job?.finance }, (p.receivedBy as Actor | undefined) ?? SYSTEM_ACTOR));
  }
  for (const d of invoices.docs) {
    const inv = d.data();
    const base = { id: d.id, code: String(inv.code), customerName: String(inv.customerName ?? ""), serviceId: (inv.serviceId as string | null) ?? null, repairId: (inv.repairId as string | null) ?? null, totalPaise: num(inv.totalPaise) };
    const list = Array.isArray(inv.payments) ? (inv.payments as { id: string; kind: string; amountPaise: number; method: string | null; paidAfterPaise: number; atMs: number; by: Actor }[]) : [];
    if (list.length) for (const p of list) out.push(invoiceMoneyEntry(base, p));
    else if (num(inv.paidPaise) > 0) out.push(invoiceMoneyEntry(base, { id: "earlier", kind: "earlier", amountPaise: num(inv.paidPaise), method: (inv.paymentMethod as string) ?? null, paidAfterPaise: num(inv.paidPaise), atMs: ms(inv.issuedAt) || Date.now(), by: (inv.createdBy as Actor) ?? SYSTEM_ACTOR }));
    if (inv.status === "cancelled" && num(inv.paidPaise) > 0) out.push(invoiceCancelMoneyEntry({ ...base, paidPaise: num(inv.paidPaise) }, SYSTEM_ACTOR, ms(inv.cancelledAt) || ms(inv.updatedAt) || Date.now()));
  }
  for (const d of expenses.docs) {
    const e = d.data();
    out.push(expenseMoneyEntry({ id: d.id, date: String(e.date), category: String(e.category), title: String(e.title ?? ""), amountPaise: num(e.amountPaise), method: (e.method as string) ?? null, vendor: (e.vendor as string | null) ?? null, voided: Boolean(e.voided), atMs: ms(e.createdAt) || Date.now() }, { uid: String(e.createdBy ?? "system"), name: "", role: "staff" }));
  }
  for (const d of stock.docs) {
    const s = d.data();
    const cost = num(s.unitCostPaise) * Math.abs(num(s.quantity));
    if (cost <= 0) continue;
    out.push(expenseMoneyEntry({ id: d.id, date: businessDateKey(new Date(ms(s.createdAt) || Date.now())), category: "parts_purchase", title: `Stock purchase: ${s.itemName ?? s.itemId ?? "item"}`, amountPaise: cost, method: null, vendor: (s.supplierName as string | null) ?? null, atMs: ms(s.createdAt) || Date.now() }, (s.actor as Actor | undefined) ?? SYSTEM_ACTOR, "purchase"));
  }
  // Only write what is missing (existing records are left exactly as they are).
  const existing = new Set<string>();
  for (let i = 0; i < out.length; i += 300) {
    const refs = out.slice(i, i + 300).map((e) => col().doc(e.id));
    const snaps = await db().getAll(...refs);
    for (const s of snaps) if (s.exists) existing.add(s.id);
  }
  const missing = out.filter((e) => e.amountPaise > 0 && !existing.has(e.id));
  for (let i = 0; i < missing.length; i += 400) {
    const batch = db().batch();
    for (const e of missing.slice(i, i + 400)) batch.set(col().doc(e.id), { ...e, createdAt: FieldValue.serverTimestamp() });
    await batch.commit();
  }
  await db().runTransaction(async (tx) => {
    writeAudit(tx, { action: "money.sync", actor, targetType: "money", targetId: "ledger", summary: `Added ${missing.length} money records from earlier payments and expenses`, requestId: ctx.requestId });
  });
  return { added: missing.length, checked: out.length };
}
