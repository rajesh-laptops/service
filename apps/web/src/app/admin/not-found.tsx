"use client";

import { FileQuestionIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageContainer } from "@/components/layouts/page-container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ADMIN_HOME } from "@/config/navigation";
import { useTranslation } from "@/lib/i18n/provider";

export default function AdminNotFound() {
  const t = useTranslation();
  return (
    <PageContainer>
      <Card>
        <EmptyState
          icon={FileQuestionIcon}
          title={t("errors.notFoundTitle")}
          description={t("errors.notFoundDescription")}
          action={
            <Button asChild size="sm">
              <Link href={ADMIN_HOME}>{t("common.goToDashboard")}</Link>
            </Button>
          }
        />
      </Card>
    </PageContainer>
  );
}
