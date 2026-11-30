import { staffSchema } from "@lsc/validation";
import { parseJsonBody, withApiHandler } from "@/lib/api/server";
import { requirePermission } from "@/lib/auth/server";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * Create a staff member AND their login credentials. Only Admin may do this.
 * The credential flow (Firebase Auth user + role custom claim + `staff` document in one
 * idempotent operation, with audit log) is implemented in Phase 2.
 */
export const POST = withApiHandler("staff.create", async (req) => {
  await requirePermission(req, "staff.manageCredentials");
  await parseJsonBody(req, staffSchema);
  throw new AppError("NOT_IMPLEMENTED", "Staff account provisioning is implemented in Phase 2.");
});
