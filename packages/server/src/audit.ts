import { COLLECTIONS } from "@lsc/constants";
import type { Actor } from "@lsc/shared-types";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import { db } from "./firebase";

export interface AuditEntry {
  action: string;
  actor: Actor;
  targetType: string;
  targetId: string | null;
  summary: string;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  requestId?: string | null;
}

function payload(e: AuditEntry) {
  return {
    ...e,
    before: e.before === undefined ? null : JSON.parse(JSON.stringify(e.before)),
    after: e.after === undefined ? null : JSON.parse(JSON.stringify(e.after)),
    reason: e.reason ?? null,
    requestId: e.requestId ?? null,
    at: FieldValue.serverTimestamp(),
  };
}

/** Append-only audit log (clients can never write; admins with audit.view can read). */
export function writeAudit(tx: Transaction, e: AuditEntry): void {
  tx.create(db().collection(COLLECTIONS.auditLogs).doc(), payload(e));
}

export async function writeAuditNow(e: AuditEntry): Promise<void> {
  await db().collection(COLLECTIONS.auditLogs).add(payload(e));
}

export async function writeSecurityEvent(type: string, details: Record<string, unknown>): Promise<void> {
  await db().collection(COLLECTIONS.securityEvents).add({ type, ...details, at: FieldValue.serverTimestamp() });
}
