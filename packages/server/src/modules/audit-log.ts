import { COLLECTIONS } from "@lsc/constants";
import type { setAuditLogHiddenSchema, z } from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";

/**
 * Admin "Delete" on the Activity log. Audit records are never erased: the entry is hidden from the
 * list (kept for the record, viewable with "Show deleted"), and the delete/restore itself is logged.
 */
export async function setAuditLogHidden(ctx: CommandContext, input: z.output<typeof setAuditLogHiddenSchema>) {
  if (ctx.caller?.role !== "admin") throw forbidden("Only the admin can delete activity log entries.");
  const actor = actorOf(ctx);
  const ref = db().collection(COLLECTIONS.auditLogs).doc(input.auditId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Activity log entry");
    const action = snap.get("action") as string;
    if (input.hidden && (action === "audit.hide" || action === "audit.restore")) {
      throw new AppError("BUSINESS_RULE", "Records of deleted or restored entries can't be deleted.", { rule: "AUDIT_META", expose: true });
    }
    if (!!snap.get("hidden") === input.hidden) return { auditId: input.auditId, hidden: input.hidden };
    tx.update(ref, input.hidden ? { hidden: true, hiddenBy: actor, hiddenAt: FieldValue.serverTimestamp(), hiddenReason: input.reason ?? null } : { hidden: false, hiddenBy: null, hiddenAt: null, hiddenReason: null });
    writeAudit(tx, {
      action: input.hidden ? "audit.hide" : "audit.restore",
      actor,
      targetType: "auditLog",
      targetId: input.auditId,
      summary: `${input.hidden ? "Deleted" : "Restored"} activity entry: ${action} — ${String(snap.get("summary") ?? "").slice(0, 120)}`,
      reason: input.reason ?? null,
      requestId: ctx.requestId,
    });
    return { auditId: input.auditId, hidden: input.hidden };
  });
}
