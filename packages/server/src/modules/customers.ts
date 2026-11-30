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
