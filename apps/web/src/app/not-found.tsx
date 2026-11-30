import Link from "next/link";
import { ADMIN_HOME } from "@/config/navigation";
import { getServerTranslator } from "@/lib/i18n/server";

export default async function NotFound() {
  const { t } = await getServerTranslator();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="text-sm font-semibold text-primary">404</p>
      <h1 className="text-2xl font-semibold tracking-tight">{t("errors.notFoundTitle")}</h1>
      <p className="max-w-md text-sm text-muted-foreground">{t("errors.notFoundDescription")}</p>
      <Link
        href={ADMIN_HOME}
        className="mt-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover"
      >
        {t("common.goToDashboard")}
      </Link>
    </main>
  );
}
