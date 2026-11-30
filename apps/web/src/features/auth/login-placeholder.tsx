"use client";

import { ArrowRightIcon, LaptopIcon, LockKeyholeIcon } from "lucide-react";
import Link from "next/link";
import { PhaseBadge } from "@/components/feedback/phase-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ADMIN_HOME } from "@/config/navigation";
import { useTranslation } from "@/lib/i18n/provider";

export function LoginPlaceholder() {
  const t = useTranslation();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4">
      <Card className="w-full max-w-sm space-y-5 p-8 text-center">
        <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-primary text-white">
          <LaptopIcon className="size-5" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold">{t("auth.loginTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("auth.loginDescription")}</p>
        </div>
        <div className="flex justify-center">
          <PhaseBadge phase={2} />
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-dashed border-border bg-muted/40 p-3 text-left text-xs text-muted-foreground">
          <LockKeyholeIcon className="size-4 shrink-0" aria-hidden="true" />
          {t("shell.authPending")}
        </div>
        <Button asChild className="w-full">
          <Link href={ADMIN_HOME}>
            {t("auth.continueToAdmin")} <ArrowRightIcon />
          </Link>
        </Button>
      </Card>
    </main>
  );
}
