import type { Metadata } from "next";
import { LoginPlaceholder } from "@/features/auth/login-placeholder";
import { getServerTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("auth.loginTitle") };
}

export default function LoginPage() {
  return <LoginPlaceholder />;
}
