"use client";

import { ServerCogIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useTranslation } from "@/lib/i18n/provider";

/** Shown when the server has no Firebase Admin credentials: portals cannot verify sessions safely. */
export function ServerSetupRequired({ problems = [] }: { problems?: string[] }) {
  const t = useTranslation();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4">
      <Card className="max-w-lg space-y-4 p-8 text-center" data-testid="server-setup-required">
        <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-warning-soft text-warning-soft-foreground">
          <ServerCogIcon className="size-6" aria-hidden="true" />
        </div>
        <h1 className="text-lg font-semibold">{t("setup.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("setup.description")}</p>
        <ul className="space-y-2 text-left text-xs" data-testid="setup-problems">
          {(problems.length ? problems : ["FIREBASE_SERVICE_ACCOUNT_JSON"]).map((p) => (
            <li key={p} className="rounded-md bg-muted px-3 py-2 font-mono">{p}</li>
          ))}
        </ul>
        <Button asChild variant="outline">
          <Link href="/">{t("setup.backHome")}</Link>
        </Button>
      </Card>
    </main>
  );
}
