import { daysBetween } from "@lsc/business-rules";
import { BOOKING_STATUSES, COLLECTIONS, SERVICE_STATUSES } from "@lsc/constants";
import type { ReportResult } from "@lsc/shared-types";
import { reportSchema, type z } from "@lsc/validation";
import { AggregateField, FieldValue, Timestamp, type Query } from "firebase-admin/firestore";
import { summaryRef } from "../aggregates";
import { writeAuditNow } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { AppError } from "../errors";
import { db } from "../firebase";
import { istInstant } from "../time";

const MAX_ROWS = 5000;
const rupees = (p: number) => Math.round(p) / 100;

function range(input: { from: string; to: string }) {
  const from = istInstant(input.from, "00:00");
  const to = new Date(istInstant(input.to, "00:00").getTime() + 86_400_000);
  if (to.getTime() - from.getTime() > 400 * 86_400_000) throw new AppError("VALIDATION_FAILED", "Reports are limited to about 13 months per run.");
  return { from: Timestamp.fromDate(from), to: Timestamp.fromDate(to) };
}

async function fetch(q: Query) {
  const snap = await q.limit(MAX_ROWS + 1).get();
  return { docs: snap.docs.slice(0, MAX_ROWS).map((d) => d.data()), truncated: snap.size > MAX_ROWS };
}

const date = (t?: { toDate(): Date } | null) => (t ? t.toDate().toISOString().slice(0, 10) : "");

/** Server-side report generation on bounded, indexed queries. CSV export happens from these rows. */
export async function generateBusinessReport(ctx: CommandContext, input: z.output<typeof reportSchema>): Promise<ReportResult> {
  const r = range(input);
  const base: Omit<ReportResult, "columns" | "rows" | "summary" | "truncated"> = { type: input.type, from: input.from, to: input.to };
  switch (input.type) {
    case "bookings": {
      let q: Query = db().collection(COLLECTIONS.bookings).where("createdAt", ">=", r.from).where("createdAt", "<", r.to);
      if (input.status) q = q.where("status", "==", input.status);
      const { docs, truncated } = await fetch(q);
      const converted = docs.filter((d) => d.status === "CONVERTED_TO_SERVICE" || d.status === "COMPLETED").length;
      return {
        ...base,
        columns: ["Booking ID", "Created", "Preferred date", "Customer", "Category", "Status"],
        rows: docs.map((d) => [d.code, date(d.createdAt), d.preferredDate, d.customerName, d.problemCategory, d.status]),
        summary: { total: docs.length, converted, conversionRatePct: docs.length ? Math.round((converted / docs.length) * 1000) / 10 : 0 },
        truncated,
      };
    }
    case "services":
    case "technicians": {
      let q: Query = db().collection(COLLECTIONS.serviceJobs).where("createdAt", ">=", r.from).where("createdAt", "<", r.to);
      if (input.technicianId) q = q.where("assignedTechnicianId", "==", input.technicianId);
      if (input.status) q = q.where("status", "==", input.status);
      const { docs, truncated } = await fetch(q);
      const delivered = docs.filter((d) => d.deliveredAt);
      const tat = delivered.map((d) => daysBetween(d.createdAt.toDate(), d.deliveredAt.toDate()));
      const avg = tat.length ? Math.round((tat.reduce((a, b) => a + b, 0) / tat.length) * 10) / 10 : 0;
      if (input.type === "technicians") {
        const by = new Map<string, { name: string; jobs: number; delivered: number; tat: number[] }>();
        for (const d of docs) {
          const key = d.assignedTechnicianId ?? "unassigned";
          const e = by.get(key) ?? { name: (d.assignedTechnicianName as string) ?? "Unassigned", jobs: 0, delivered: 0, tat: [] as number[] };
          e.jobs++;
          if (d.deliveredAt) {
            e.delivered++;
            e.tat.push(daysBetween(d.createdAt.toDate(), d.deliveredAt.toDate()));
          }
          by.set(key, e);
        }
        return {
          ...base,
          columns: ["Technician", "Jobs", "Delivered", "Completion %", "Avg turnaround (days)"],
          rows: [...by.values()].map((e) => [e.name, e.jobs, e.delivered, e.jobs ? Math.round((e.delivered / e.jobs) * 100) : 0, e.tat.length ? Math.round((e.tat.reduce((a, b) => a + b, 0) / e.tat.length) * 10) / 10 : 0]),
          summary: { technicians: by.size, jobs: docs.length, averageTurnaroundDays: avg },
          truncated,
        };
      }
      return {
        ...base,
        columns: ["Service ID", "Created", "Customer", "Laptop", "Source", "Technician", "Status", "Delivered", "Turnaround (days)", "Charges (₹)"],
        rows: docs.map((d) => [d.code, date(d.createdAt), d.customerName, `${d.laptop.brand} ${d.laptop.model}`, d.source.type, d.assignedTechnicianName ?? "", d.status, date(d.deliveredAt), d.deliveredAt ? Math.round(daysBetween(d.createdAt.toDate(), d.deliveredAt.toDate()) * 10) / 10 : "", rupees(d.finance.chargesTotalPaise)]),
        summary: { total: docs.length, delivered: delivered.length, pending: docs.length - delivered.length, averageTurnaroundDays: avg },
        truncated,
      };
    }
    case "dealers": {
      const dealers = await fetch(db().collection(COLLECTIONS.dealerProfiles));
      let q: Query = db().collection(COLLECTIONS.dealerSubmissions).where("createdAt", ">=", r.from).where("createdAt", "<", r.to);
      if (input.dealerId) q = q.where("dealerId", "==", input.dealerId);
      const subs = await fetch(q);
      return {
        ...base,
        columns: ["Dealer", "Code", "Submissions (period)", "Converted (period)", "Outstanding (₹)", "Status"],
        rows: dealers.docs
          .filter((d) => !input.dealerId || d.id === input.dealerId)
          .map((d) => {
            const own = subs.docs.filter((s) => s.dealerId === d.id);
            return [d.businessName, d.code, own.length, own.filter((s) => s.serviceId).length, rupees(d.balancePaise ?? 0), d.status];
          }),
        summary: { dealers: dealers.docs.length, submissions: subs.docs.length, outstanding: rupees(dealers.docs.reduce((a, d) => a + (d.balancePaise ?? 0), 0)) },
        truncated: dealers.truncated || subs.truncated,
      };
    }
    case "revenue": {
      const snap = await db().collection(COLLECTIONS.dashboardAggregates).where("date", ">=", input.from).where("date", "<=", input.to).orderBy("date").limit(400).get();
      const rows = snap.docs.map((d) => {
        const x = d.data();
        return [x.date, rupees(x.collectedPaise ?? 0), rupees(x.refundedPaise ?? 0), rupees((x.collectedPaise ?? 0) - (x.refundedPaise ?? 0)), x.payments ?? 0, x.bookings ?? 0, x.servicesDelivered ?? 0];
      });
      const sum = (i: number) => Math.round(rows.reduce((a, r) => a + (r[i] as number), 0) * 100) / 100;
      const summary = await summaryRef().get();
      return {
        ...base,
        columns: ["Date", "Collected (₹)", "Refunded (₹)", "Net (₹)", "Payments", "Bookings", "Delivered"],
        rows,
        summary: { collected: sum(1), refunded: sum(2), net: sum(3), outstanding: rupees((summary.get("outstandingPaise") as number) ?? 0) },
        truncated: false,
      };
    }
    case "payments": {
      const { docs, truncated } = await fetch(db().collection(COLLECTIONS.payments).where("createdAt", ">=", r.from).where("createdAt", "<", r.to));
      const byMethod: Record<string, number> = {};
      for (const d of docs) if (d.type === "PAYMENT" && !d.reversed) byMethod[d.method] = (byMethod[d.method] ?? 0) + rupees(d.amountPaise);
      return {
        ...base,
        columns: ["Payment ID", "Date", "Service ID", "Type", "Method", "Amount (₹)", "Reference", "Received by"],
        rows: docs.map((d) => [d.code, date(d.createdAt), d.serviceCode, d.type, d.method, rupees(d.amountPaise), d.reference ?? "", d.receivedBy?.name ?? ""]),
        summary: byMethod,
        truncated,
      };
    }
    case "inventory": {
      const items = await fetch(db().collection(COLLECTIONS.inventoryItems).where("active", "==", true));
      const usage = await fetch(db().collection(COLLECTIONS.partsUsage).where("createdAt", ">=", r.from).where("createdAt", "<", r.to));
      const used = new Map<string, number>();
      usage.docs.forEach((u) => used.set(u.itemId, (used.get(u.itemId) ?? 0) + u.quantity));
      return {
        ...base,
        columns: ["Part", "SKU", "Stock", "Reserved", "Available", "Min stock", "Low stock", "Used in period"],
        rows: items.docs.map((i) => [i.name, i.sku, i.stock, i.reserved, i.stock - i.reserved, i.minStock, i.stock - i.reserved <= i.minStock ? "YES" : "", used.get(i.id) ?? 0]),
        summary: { items: items.docs.length, lowStock: items.docs.filter((i) => i.stock - i.reserved <= i.minStock).length, unitsUsed: [...used.values()].reduce((a, b) => a + b, 0) },
        truncated: items.truncated || usage.truncated,
      };
    }
    case "whatsapp": {
      const { docs, truncated } = await fetch(db().collection(COLLECTIONS.whatsappMessages).where("createdAt", ">=", r.from).where("createdAt", "<", r.to));
      const out = docs.filter((d) => d.direction === "outbound");
      const by = (s: string) => out.filter((d) => d.status === s).length;
      return {
        ...base,
        columns: ["Date", "Direction", "To/From", "Template", "Event", "Status", "Error"],
        rows: docs.map((d) => [date(d.createdAt), d.direction, d.to ?? d.from ?? "", d.templateName ?? "", d.event ?? "", d.status, d.error?.message ?? ""]),
        summary: { outbound: out.length, sent: by("sent"), delivered: by("delivered"), read: by("read"), failed: by("failed"), deliveryRatePct: out.length ? Math.round(((by("delivered") + by("read")) / out.length) * 1000) / 10 : 0 },
        truncated,
      };
    }
  }
}

/** Recompute dashboard counters from source collections using count() aggregations. */
export async function rebuildDashboardAggregates(ctx: CommandContext | null) {
  const c = db();
  const counts = async (col: string, field: string, values: readonly string[]) =>
    Object.fromEntries(await Promise.all(values.map(async (v) => [v, (await c.collection(col).where(field, "==", v).count().get()).data().count] as const)));
  const [bookingsByStatus, servicesByStatus] = await Promise.all([counts(COLLECTIONS.bookings, "status", BOOKING_STATUSES), counts(COLLECTIONS.serviceJobs, "status", SERVICE_STATUSES)]);
  const total = async (col: string, q?: (x: Query) => Query) => (await (q ? q(c.collection(col)) : c.collection(col)).count().get()).data().count;
  // Sum aggregation needs a composite index (firestore.indexes.json). Until it is deployed, fall back
  // to summing the two fields directly so the dashboard still rebuilds instead of failing.
  const customerJobs = c.collection(COLLECTIONS.serviceJobs).where("dealerId", "==", null);
  const outstanding = await customerJobs
    .aggregate({ charges: AggregateField.sum("finance.chargesTotalPaise"), paid: AggregateField.sum("finance.netPaidPaise") })
    .get()
    .then((r) => r.data())
    .catch(async () => {
      const snap = await customerJobs.select("finance.chargesTotalPaise", "finance.netPaidPaise").limit(20_000).get();
      let charges = 0;
      let paid = 0;
      for (const d of snap.docs) {
        charges += Number(d.get("finance.chargesTotalPaise") ?? 0);
        paid += Number(d.get("finance.netPaidPaise") ?? 0);
      }
      return { charges, paid };
    });
  const dealerAgg = (await c.collection(COLLECTIONS.dealerProfiles).aggregate({ bal: AggregateField.sum("balancePaise") }).get()).data();
  const summary = {
    bookingsByStatus,
    servicesByStatus,
    totals: {
      bookings: await total(COLLECTIONS.bookings),
      services: await total(COLLECTIONS.serviceJobs),
      customers: await total(COLLECTIONS.customerProfiles),
      dealers: await total(COLLECTIONS.dealerProfiles),
      staff: await total(COLLECTIONS.users, (q) => q.where("role", "==", "staff").where("status", "==", "active")),
      completedServices: await total(COLLECTIONS.serviceJobs, (q) => q.where("deliveredAt", "!=", null)),
    },
    outstandingPaise: (outstanding.charges ?? 0) - (outstanding.paid ?? 0),
    dealerOutstandingPaise: dealerAgg.bal ?? 0,
    rebuiltAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
  await summaryRef().set(summary);
  if (ctx?.caller) await writeAuditNow({ action: "aggregates.rebuild", actor: actorOf(ctx), targetType: "dashboard", targetId: "summary", summary: "Dashboard counters rebuilt" });
  return { rebuilt: true };
}
