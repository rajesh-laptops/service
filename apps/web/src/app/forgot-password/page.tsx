import type { Metadata } from "next";
import { Suspense } from "react";
import { ForgotPasswordScreen } from "@/features/auth/login";
import { getServerTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("auth.resetTitle"), robots: { index: false } };
}

export default function ForgotPasswordPage() {
  return (
    <Suspense>
      <ForgotPasswordScreen />
    </Suspense>
  );
}
