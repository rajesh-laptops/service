import { COLLECTIONS } from "@lsc/constants";
import { dealerSchema } from "@lsc/validation";
import { ok, parseJsonBody, withApiHandler } from "@/lib/api/server";
import { requirePermission } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";

export const dynamic = "force-dynamic";

export const POST = withApiHandler("dealers.create", async (req, { requestId }) => {
  const caller = await requirePermission(req, "dealers.manage");
  const input = await parseJsonBody(req, dealerSchema);
  const now = new Date().toISOString();
  const ref = await getAdminDb()
    .collection(COLLECTIONS.dealers)
    .add({
      ...input,
      status: "active",
      totalSubmissions: 0,
      pendingSettlementPaise: 0,
      createdAt: now,
      updatedAt: now,
      createdBy: caller.uid,
    });
  return ok({ id: ref.id }, { status: 201, requestId });
});
