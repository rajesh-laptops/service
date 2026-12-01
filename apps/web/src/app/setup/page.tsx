import type { Metadata } from "next";
import { getBootstrapStatus, isAdminConfigured, probeFirebaseAdmin } from "@lsc/server";
import { SetupScreen, type BootstrapStatus } from "@/features/auth/setup";
import { getServerTranslator } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("setup.title"), robots: { index: false } };
}

async function loadInitialBootstrap(): Promise<{
  status: BootstrapStatus | null;
  error: string | null;
  timedOut: boolean;
  authNotice: string | null;
}> {
  if (!isAdminConfigured()) {
    return {
      status: null,
      error: "Firebase Admin credentials are not configured on the server (set FIREBASE_SERVICE_ACCOUNT_JSON).",
      timedOut: false,
      authNotice: null,
    };
  }
  try {
    const [status, probe] = await Promise.all([
      getBootstrapStatus(3500),
      probeFirebaseAdmin(3500).catch(() => null),
    ]);
    return {
      status,
      error: null,
      timedOut: false,
      authNotice: probe && !probe.authOk ? probe.authError : null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (/timed out/i.test(msg)) {
      return { status: null, error: null, timedOut: true, authNotice: null };
    }
    return { status: null, error: msg || "Could not check initialization status.", timedOut: false, authNotice: null };
  }
}

export default async function SetupPage() {
  const initial = await loadInitialBootstrap();
  return (
    <SetupScreen
      initialStatus={initial.status}
      initialError={initial.error}
      initialTimedOut={initial.timedOut}
      initialAuthNotice={initial.authNotice}
    />
  );
}
