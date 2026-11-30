import { isAdminConfigured, whatsappPublicStatus } from "@lsc/server";
import { newRequestId, ok } from "@/lib/api/server";
import { clientEnv } from "@/lib/env/client-env";
import { getFirebaseClientConfig } from "@/lib/firebase/config";

export const dynamic = "force-dynamic";

/** Non-sensitive configuration health: presence only, never values. */
export async function GET() {
  const c = getFirebaseClientConfig();
  return ok(
    {
      status: "ok",
      environment: clientEnv.NEXT_PUBLIC_APP_ENV,
      firebase: { clientConfigured: c.configured, adminConfigured: isAdminConfigured(), emulator: clientEnv.NEXT_PUBLIC_USE_FIREBASE_EMULATORS, projectId: c.configured ? c.projectId : null },
      whatsapp: whatsappPublicStatus(),
      time: new Date().toISOString(),
    },
    newRequestId(),
  );
}
