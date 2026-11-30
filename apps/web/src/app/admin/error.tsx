"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ErrorState } from "@/components/feedback/error-state";
import { PageContainer } from "@/components/layouts/page-container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ADMIN_HOME } from "@/config/navigation";
import { useTranslation } from "@/lib/i18n/provider";
import { createLogger } from "@/lib/logging";

const log = createLogger("admin:error-boundary");

/** Route-level error boundary: keeps the shell usable and offers recovery. */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslation();
  useEffect(() => {
    log.error("render_failed", { message: error.message, digest: error.digest });
  }, [error]);
  return (
    <PageContainer>
      <Card>
        <ErrorState
          onRetry={reset}
          reference={error.digest}
          action={
            <Button asChild variant="ghost" size="sm">
              <Link href={ADMIN_HOME}>{t("common.goToDashboard")}</Link>
            </Button>
          }
        />
      </Card>
    </PageContainer>
  );
}
