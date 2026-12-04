import { isValidIndianMobile } from "@lsc/validation";
import { extractCustomerFirstName, whatsappNotificationEligibility } from "@lsc/business-rules";
import { COLLECTIONS } from "@lsc/constants";
import type { CustomerProfile, NotificationJobDoc } from "@lsc/shared-types";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { trackingUrlFor } from "../crypto";
import { db } from "../firebase";
import { getSettings } from "../settings";
import { autoSetupWhatsAppIfDue, canSend, findTemplate, sendAndRecord } from "../whatsapp/service";
import { SYSTEM_ACTOR } from "../context";

const jobs = () => db().collection(COLLECTIONS.notificationJobs);
const MAX_ATTEMPTS = 5;
const LEASE_MS = 2 * 60_000;
const backoffMs = (attempt: number) => Math.min(60 * 60_000, 30_000 * 2 ** (attempt - 1));

export type ProcessOutcome = "SENT" | "FAILED" | "SKIPPED" | "RETRY_SCHEDULED" | "NOT_CLAIMED";

/**
 * Process one notification job. Safe to call concurrently and repeatedly (inline after a command,
 * from the Firestore trigger and from the scheduled sweep): a lease-based claim guarantees the
 * message is sent at most once per attempt, and a SENT/SKIPPED job is never sent again.
 */
export async function processNotificationJob(jobId: string): Promise<ProcessOutcome> {
  const ref = jobs().doc(jobId);
  const claimed = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const job = snap.data() as NotificationJobDoc & { leaseUntil?: Timestamp };
    const now = Date.now();
    const due = !job.nextAttemptAt || job.nextAttemptAt.toMillis() <= now;
    const claimable = (job.status === "PENDING" && due) || (job.status === "FAILED" && due && job.attempts < MAX_ATTEMPTS && job.nextAttemptAt) || (job.status === "PROCESSING" && (job.leaseUntil?.toMillis() ?? 0) < now);
    if (!claimable) return null;
    tx.update(ref, { status: "PROCESSING", attempts: FieldValue.increment(1), leaseUntil: Timestamp.fromMillis(now + LEASE_MS) });
    return { ...job, attempts: job.attempts + 1 };
  });
  if (!claimed) return "NOT_CLAIMED";

  const finish = (data: Record<string, unknown>) => ref.update({ ...data, leaseUntil: null });
  try {
    const settings = await getSettings();
    const customer = claimed.customerId ? ((await db().collection(COLLECTIONS.customerProfiles).doc(claimed.customerId).get()).data() as CustomerProfile | undefined) : undefined;
    const template = await findTemplate(claimed.event, claimed.locale);
    const phone = claimed.recipientPhone ?? customer?.phone ?? null;
    const eligibility = whatsappNotificationEligibility({
      configured: canSend(),
      eventEnabled: settings.automation[claimed.event] !== false,
      consent: customer?.whatsapp?.consent ?? "unknown",
      optedOut: customer?.whatsapp?.optedOut ?? false,
      phoneValid: !!phone && isValidIndianMobile(phone),
      templateStatus: template?.approvalStatus ?? null,
      templateEnabled: template?.enabled ?? false,
    });
    if (!eligibility.ok) {
      // Missing / not-yet-approved template: let the app submit and sync templates itself (throttled).
      if (eligibility.code === "NO_TEMPLATE" || eligibility.code === "TEMPLATE_NOT_APPROVED") await autoSetupWhatsAppIfDue().catch(() => null);
      // Honest record of why nothing was sent; never retried automatically.
      await finish({ status: "SKIPPED", lastError: `${eligibility.code}: ${eligibility.message}` });
      return "SKIPPED";
    }
    const params = template!.variables.map((v) => claimed.variables[v] ?? "-");
    const { messageId, result } = await sendAndRecord({
      phone: phone!,
      kind: "template",
      template: template!,
      params,
      serviceId: claimed.serviceId,
      event: claimed.event,
      sentBy: SYSTEM_ACTOR,
      customer: customer ? { id: customer.id, name: customer.name } : null,
    });
    if (result.ok) {
      await finish({ status: "SENT", messageId, sentAt: FieldValue.serverTimestamp(), lastError: null, nextAttemptAt: null });
      return "SENT";
    }
    const retry = result.error!.retryable && claimed.attempts < MAX_ATTEMPTS;
    await finish({ status: "FAILED", messageId, lastError: `${result.error!.code}: ${result.error!.message}`, nextAttemptAt: retry ? Timestamp.fromMillis(Date.now() + backoffMs(claimed.attempts)) : null });
    return retry ? "RETRY_SCHEDULED" : "FAILED";
  } catch (e) {
    const retry = claimed.attempts < MAX_ATTEMPTS;
    await finish({ status: "FAILED", lastError: `INTERNAL: ${(e as Error).message}`, nextAttemptAt: retry ? Timestamp.fromMillis(Date.now() + backoffMs(claimed.attempts)) : null });
    return retry ? "RETRY_SCHEDULED" : "FAILED";
  }
}

/** Process due jobs (pending, retries, expired leases). Bounded per run. */
export async function sweepNotificationJobs(limit = 50): Promise<Record<ProcessOutcome, number>> {
  const now = Timestamp.now();
  const [pending, failed, stuck] = await Promise.all([
    jobs().where("status", "==", "PENDING").where("nextAttemptAt", "<=", now).limit(limit).get(),
    jobs().where("status", "==", "FAILED").where("nextAttemptAt", "<=", now).limit(limit).get(),
    jobs().where("status", "==", "PROCESSING").where("leaseUntil", "<=", now).limit(limit).get(),
  ]);
  const out: Record<ProcessOutcome, number> = { SENT: 0, FAILED: 0, SKIPPED: 0, RETRY_SCHEDULED: 0, NOT_CLAIMED: 0 };
  for (const d of [...pending.docs, ...failed.docs, ...stuck.docs]) out[await processNotificationJob(d.id)]++;
  return out;
}

/** Process jobs created by a command right after it commits (best effort; the sweep is the safety net). */
export async function processRecentJobs(sinceMs: number): Promise<void> {
  const snap = await jobs().where("status", "==", "PENDING").where("createdAt", ">=", Timestamp.fromMillis(sinceMs - 2000)).limit(20).get();
  await Promise.all(snap.docs.map((d) => processNotificationJob(d.id).catch(() => "FAILED")));
}

/** Daily reminder for estimates awaiting approval for more than 24 hours (sent once per estimate). */
export async function enqueueApprovalReminders(): Promise<number> {
  const cutoff = Timestamp.fromMillis(Date.now() - 24 * 3600_000);
  const snap = await db().collection(COLLECTIONS.estimates).where("status", "==", "PUBLISHED").where("createdAt", "<=", cutoff).limit(100).get();
  let n = 0;
  for (const e of snap.docs) {
    const jobSnap = await db().collection(COLLECTIONS.serviceJobs).doc(e.get("serviceId") as string).get();
    if (!jobSnap.exists || jobSnap.get("status") !== "AWAITING_CUSTOMER_APPROVAL") continue;
    try {
      const customerName = String(jobSnap.get("customerName") ?? "");
      const repairId = String(jobSnap.get("repairId") ?? jobSnap.get("code") ?? "");
      await jobs().doc(`estimate_approval_required_${e.id}`).create({
        id: `estimate_approval_required_${e.id}`,
        event: "estimate_approval_required",
        channel: "whatsapp",
        recipientPhone: jobSnap.get("customerPhone"),
        customerId: jobSnap.get("customerId"),
        serviceId: jobSnap.id,
        bookingId: null,
        variables: {
          customer_first_name: extractCustomerFirstName(customerName),
          customer_name: customerName,
          service_code: String(jobSnap.get("code") ?? ""),
          repair_id: repairId,
          tracking_url: trackingUrlFor(repairId),
          business_name: (await getSettings()).profile?.businessName ?? "Rajesh Laptop Repairs",
        },
        locale: jobSnap.get("preferredLocale") ?? "en",
        status: "PENDING",
        attempts: 0,
        lastError: null,
        messageId: null,
        createdAt: FieldValue.serverTimestamp(),
        sentAt: null,
        nextAttemptAt: FieldValue.serverTimestamp(),
      });
      n++;
    } catch {
      // already reminded
    }
  }
  return n;
}
