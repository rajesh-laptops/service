import { diagnoseAdminConfig, probeFirebaseAdmin, whatsappPublicStatus } from "@lsc/server";
import { newRequestId, ok } from "@/lib/api/server";
import { clientEnv } from "@/lib/env/client-env";
import { getFirebaseClientConfig } from "@/lib/firebase/config";
import { getMediaStorageStatus } from "@/lib/storage/provider";

export const dynamic = "force-dynamic";

/**
 * The live probe is unauthenticated, so its result is cached per server instance.
 * This keeps repeated `?probe=1` requests from turning into repeated Firebase Auth/Firestore calls.
 */
const PROBE_TTL_MS = 60_000;
let probeCache: { at: number; value: Awaited<ReturnType<typeof probeFirebaseAdmin>> } | null = null;

async function cachedProbe() {
  if (probeCache && Date.now() - probeCache.at < PROBE_TTL_MS) return probeCache.value;
  const value = await probeFirebaseAdmin();
  probeCache = { at: Date.now(), value };
  return value;
}

/** Non-sensitive configuration health: presence and problems only, never values. */
export async function GET(req: Request) {
  const c = getFirebaseClientConfig();
  const admin = diagnoseAdminConfig();
  const url = new URL(req.url);
  const probe = url.searchParams.get("probe") === "1" && admin.configured ? await cachedProbe() : undefined;
  return ok(
    {
      status: "ok",
      environment: clientEnv.NEXT_PUBLIC_APP_ENV,
      firebase: {
        clientConfigured: c.configured,
        clientMissing: c.configured ? [] : c.missing,
        projectId: c.configured ? c.projectId : null,
        emulator: clientEnv.NEXT_PUBLIC_USE_FIREBASE_EMULATORS,
        adminConfigured: admin.configured,
        adminSource: admin.source,
        adminProblems: admin.problems,
        ...(probe ? { probe } : {}),
      },
      whatsapp: whatsappPublicStatus(),
      mediaStorage: getMediaStorageStatus(),
      time: new Date().toISOString(),
    },
    newRequestId(),
  );
}
