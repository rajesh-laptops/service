import { COLLECTIONS } from "@lsc/constants";
import { customerSchema } from "@lsc/validation";
import { ok, parseJsonBody, withApiHandler } from "@/lib/api/server";
import { requirePermission } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";

export const dynamic = "force-dynamic";

export const POST = withApiHandler("customers.create", async (req, { requestId }) => {
  const caller = await requirePermission(req, "customers.manage");
  const input = await parseJsonBody(req, customerSchema);
  const now = new Date().toISOString();
  // Phase 2: display ids (CUS-xxxx) are allocated in a transaction on `counters/customers`.
  const ref = await getAdminDb()
    .collection(COLLECTIONS.customers)
    .add({ ...input, totalServices: 0, createdAt: now, updatedAt: now, createdBy: caller.uid });
  return ok({ id: ref.id }, { status: 201, requestId });
});
