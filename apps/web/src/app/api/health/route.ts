import type { HealthStatus } from "@lsc/shared-types";
import { ok, withApiHandler } from "@/lib/api/server";
import { clientEnv } from "@/lib/env/client-env";
import { getServerEnv } from "@/lib/env/server-env";
import { resolveAdminConfig } from "@/lib/firebase/admin";
import { getFirebaseClientConfig } from "@/lib/firebase/config";
import { computeWhatsAppStatus } from "@/lib/whatsapp/status";

export const dynamic = "force-dynamic";

/** Non-sensitive configuration health. Reports presence of configuration, never values. */
export const GET = withApiHandler("health", async (_req, { requestId }) => {
  const env = getServerEnv();
  const clientConfig = getFirebaseClientConfig();
  const admin = resolveAdminConfig(env);
  const data: HealthStatus = {
    status: "ok",
    environment: clientEnv.NEXT_PUBLIC_APP_ENV,
    firebase: {
      clientConfigured: clientConfig.configured,
      adminConfigured: admin.configured,
      emulator: clientEnv.NEXT_PUBLIC_USE_FIREBASE_EMULATORS,
      projectId: clientConfig.configured ? clientConfig.projectId : null,
    },
    whatsappConfigured: computeWhatsAppStatus(env).state !== "not_configured",
    time: new Date().toISOString(),
  };
  return ok(data, { requestId });
});
