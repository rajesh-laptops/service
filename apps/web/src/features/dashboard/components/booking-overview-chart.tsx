"use client";

import { BarChart3Icon } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState } from "@/components/feedback/empty-state";
import { useI18n } from "@/lib/i18n/provider";
import { formatDate } from "@/lib/utils/format";
import type { DailyCount } from "../model/metrics";

/** Single-series magnitude over time → one hue, no legend (the card title names the series). */
export function BookingOverviewChart({ data }: { data: DailyCount[] }) {
  const { t, locale } = useI18n();
  const total = data.reduce((sum, d) => sum + d.count, 0);
  if (total === 0)
    return (
      <EmptyState size="compact" icon={BarChart3Icon} title={t("dashboard.bookingOverviewEmpty")} />
    );

  const rows = data.map((d) => ({
    label: formatDate(d.date, locale, { day: "numeric", month: "short", year: undefined }),
    weekday: formatDate(d.date, locale, {
      weekday: "short",
      day: undefined,
      month: undefined,
      year: undefined,
    }),
    count: d.count,
  }));

  return (
    <figure className="m-0">
      <div className="h-64 w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart
            data={rows}
            margin={{ top: 8, right: 4, left: -20, bottom: 0 }}
            barCategoryGap="28%"
          >
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis
              dataKey="weekday"
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
              width={44}
            />
            <Tooltip
              cursor={{ fill: "var(--muted)", opacity: 0.6 }}
              contentStyle={{
                background: "var(--popover)",
                border: "1px solid var(--border)",
                borderRadius: 10,
                fontSize: 12,
                color: "var(--foreground)",
              }}
              labelFormatter={(_, payload) =>
                (payload?.[0]?.payload as { label?: string } | undefined)?.label ?? ""
              }
              formatter={(value) => [value, t("dashboard.bookingsSeries")]}
            />
            <Bar dataKey="count" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={36} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* Accessible data table equivalent of the chart */}
      <table className="sr-only">
        <caption>{t("dashboard.bookingOverview")}</caption>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td>{r.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
