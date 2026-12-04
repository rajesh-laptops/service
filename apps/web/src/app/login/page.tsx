import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginScreen } from "@/features/auth/login";
import { getServerTranslator } from "@/lib/i18n/server";
import { PORTAL_HOME } from "@/lib/session/constants";
import { getSession } from "@/lib/session/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("auth.signIn"), robots: { index: false } };
}

/**
 * Already signed-in users go straight to their own portal (the installed app opens here),
 * so staff and dealers are not asked to sign in again every time they open it.
 */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reason?: string }> }) {
  const { next, reason } = await searchParams;
  if (!reason) {
    const session = await getSession();
    if (session.kind === "ok") {
      const home = PORTAL_HOME[session.caller.role];
      redirect(next && next.startsWith(`/${session.caller.role}/`) ? next : home);
    }
  }
  return (
    <Suspense>
      <LoginScreen />
    </Suspense>
  );
}
