"use client";

import { CheckCircle2Icon, ClockIcon, FormInputIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { SettingsSection } from "@/config/settings";
import { useTranslation } from "@/lib/i18n/provider";

/** Wraps a settings section and states clearly whether it is functional, validation-only or reserved. */
export function SettingsPanel({
  section,
  children,
}: {
  section: SettingsSection;
  children: ReactNode;
}) {
  const t = useTranslation();
  const a = section.availability;
  const badge =
    a.kind === "functional" ? (
      <Badge tone="success">
        <CheckCircle2Icon aria-hidden="true" /> {t("common.functional")}
      </Badge>
    ) : a.kind === "validation" ? (
      <Badge tone="info">
        <FormInputIcon aria-hidden="true" /> {t("common.phaseLabel", { phase: a.phase })}
      </Badge>
    ) : (
      <Badge tone="outline">
        <ClockIcon aria-hidden="true" /> {t("common.reserved")} ·{" "}
        {t("common.phaseLabel", { phase: a.phase })}
      </Badge>
    );
  const note =
    a.kind === "functional"
      ? t("settings.functionalNote")
      : a.kind === "validation"
        ? t("settings.validationOnlyNote")
        : t("settings.reservedNote", { phase: a.phase });
  return (
    <Card data-testid={`settings-${section.slug}`} data-availability={a.kind}>
      <CardHeader className="flex-col gap-3 border-b border-border pb-4 sm:flex-row">
        <div className="min-w-0">
          <CardTitle className="text-base">{t(section.labelKey)}</CardTitle>
          <CardDescription>{t(section.descriptionKey)}</CardDescription>
          <p className="mt-2 text-xs text-muted-foreground">{note}</p>
        </div>
        {badge}
      </CardHeader>
      <CardContent className="pt-5">{children}</CardContent>
    </Card>
  );
}
