"use client";

import { PieChartIcon } from "lucide-react";
import type { ServiceJobStatus } from "@lsc/constants";
import { EmptyState } from "@/components/feedback/empty-state";
import { useI18n } from "@/lib/i18n/provider";
import { formatNumber } from "@/lib/utils/format";

/**
 * Ten categories would need ten hues in a donut; a ranked bar list in one hue reads faster,
 * keeps labels in text color, and stays colorblind-safe.
 */
export function StatusDistribution({
  data,
}: {
  data: { status: ServiceJobStatus; count: number }[];
}) {
  const { t, locale } = useI18n();
  const total = data.reduce((s, d) => s + d.count, 0);
  if (total === 0)
    return (
      <EmptyState
        size="compact"
        icon={PieChartIcon}
        title={t("dashboard.statusDistributionEmpty")}
      />
    );
  const max = Math.max(...data.map((d) => d.count));
  return (
    <ul className="space-y-3" data-testid="status-distribution">
      {data.map((d) => {
        const pct = Math.round((d.count / total) * 100);
        return (
          <li
            key={d.status}
            className="group"
            title={`${t(`status.service.${d.status}`)}: ${d.count} (${pct}%)`}
          >
            <div className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
              <span className="truncate">{t(`status.service.${d.status}`)}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                <span className="font-semibold text-foreground">
                  {formatNumber(d.count, locale)}
                </span>{" "}
                · {pct}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-muted">
              <div
                className="h-2 rounded-full bg-chart-1 transition-[width] duration-300 group-hover:opacity-85"
                style={{ width: `${(d.count / max) * 100}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
