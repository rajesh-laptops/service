"use client";

import { useI18n } from "@/lib/i18n/provider";
import { formatCurrency } from "@/lib/utils/format";

export function Money({ paise, className }: { paise: number | null | undefined; className?: string }) {
  const { locale } = useI18n();
  return <span className={className ?? "tabular-nums"}>{formatCurrency(paise ?? 0, locale)}</span>;
}
