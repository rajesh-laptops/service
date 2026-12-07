import { COLLECTIONS } from "@lsc/constants";
import type { PaymentDoc, ServiceJobDoc } from "@lsc/shared-types";
import type { paymentDeskSearchSchema, serviceIdSchema, z } from "@lsc/validation";
import type { CommandContext } from "../context";
import { notFound } from "../errors";
import { db } from "../firebase";

const DELIVERED = ["DELIVERED", "WARRANTY_ACTIVE", "CLOSED"] as const;

const iso = (v: unknown) => ((v as { toDate?: () => Date } | null)?.toDate?.() ?? null)?.toISOString() ?? null;

export interface PaymentDeskRepair {
  serviceId: string;
  repairId: string;
  code: string;
  customerName: string;
  customerPhone: string;
  laptop: string;
  deliveredAt: string | null;
  chargesPaise: number;
  paidPaise: number;
}

function toRow(id: string, j: ServiceJobDoc): PaymentDeskRepair {
  return {
    serviceId: id,
    repairId: j.repairId ?? j.code,
    code: j.code,
    customerName: j.customerName,
    customerPhone: j.customerPhone,
    laptop: `${j.laptop.brand} ${j.laptop.model}`,
    deliveredAt: iso((j as unknown as { deliveredAt?: unknown }).deliveredAt ?? null),
    chargesPaise: j.finance.chargesTotalPaise,
    paidPaise: j.finance.netPaidPaise,
  };
}

/**
 * Payments page: delivered customer repairs to record payments against. Only the fields needed to
 * pick the right repair are returned (least privilege — staff with payments.create need not see all
 * repair details). Search by Repair ID, mobile number or customer name.
 */
export async function searchDeliveredRepairs(_ctx: CommandContext, input: z.output<typeof paymentDeskSearchSchema>) {
  const c = db().collection(COLLECTIONS.serviceJobs);
  const q = input.q.trim();
  const digits = q.replace(/\D/g, "");
  let docs;
  if (/^[A-Z]{2,5}-[A-Z0-9-]{4,}$/i.test(q)) {
    const [byRepair, byCode] = await Promise.all([c.where("repairId", "==", q.toUpperCase()).limit(5).get(), c.where("code", "==", q.toUpperCase()).limit(5).get()]);
    docs = [...byRepair.docs, ...byCode.docs];
  } else if (digits.length >= 10) {
    docs = (await c.where("customerPhone", "==", digits.slice(-10)).limit(50).get()).docs;
  } else {
    docs = (await c.where("status", "in", [...DELIVERED]).limit(300).get()).docs;
  }
  const needle = q.toLowerCase();
  const rows = docs
    .map((d) => ({ id: d.id, j: d.data() as ServiceJobDoc }))
    .filter(({ j }) => !j.dealerId && (DELIVERED as readonly string[]).includes(j.status))
    .filter(({ j }) => !needle || digits.length >= 10 || /^[A-Z]{2,5}-/i.test(q) || j.customerName.toLowerCase().includes(needle) || j.laptop.model.toLowerCase().includes(needle))
    .map(({ id, j }) => toRow(id, j))
    .sort((a, b) => (b.deliveredAt ?? "").localeCompare(a.deliveredAt ?? ""));
  const unique = [...new Map(rows.map((r) => [r.serviceId, r])).values()];
  return { repairs: unique.slice(0, 50) };
}

/** Payment history of one repair (who recorded each payment, when, how). */
export async function listRepairPayments(_ctx: CommandContext, input: z.output<typeof serviceIdSchema>) {
  const job = await db().collection(COLLECTIONS.serviceJobs).doc(input.serviceId).get();
  if (!job.exists || job.get("dealerId")) throw notFound("Service job");
  const snap = await db().collection(COLLECTIONS.payments).where("serviceId", "==", input.serviceId).limit(100).get();
  const payments = snap.docs
    .map((d) => {
      const p = d.data() as PaymentDoc;
      return { id: d.id, code: p.code, type: p.type, amountPaise: p.amountPaise, method: p.method, reference: p.reference, reversed: p.reversed, recordedBy: p.receivedBy?.name ?? "", at: iso(p.createdAt) };
    })
    .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
  return { repair: toRow(job.id, job.data() as ServiceJobDoc), payments };
}
