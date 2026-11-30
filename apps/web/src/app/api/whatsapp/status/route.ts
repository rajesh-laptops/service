import { ok, withApiHandler } from "@/lib/api/server";
import { getServerEnv } from "@/lib/env/server-env";
import { computeWhatsAppStatus } from "@/lib/whatsapp/status";

export const dynamic = "force-dynamic";

export const GET = withApiHandler("whatsapp.status", async (_req, { requestId }) => {
  return ok(computeWhatsAppStatus(getServerEnv()), { requestId });
});
