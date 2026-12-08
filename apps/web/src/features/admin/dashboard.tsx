"use client";

import { AGGREGATE_DOC } from "@lsc/constants";
import type { AuditLogDoc, BookingDoc, DailyRevenueDoc, DashboardAggregateDoc, StaffProfile } from "@lsc/shared-types";
import { orderBy, where } from "firebase/firestore";
import {
  ActivityIcon,
  CalendarCheck2Icon,
  CalendarPlusIcon,
  ClipboardListIcon,
  HourglassIcon,
  IndianRupeeIcon,
  PackageCheckIcon,
  StethoscopeIcon,
  StoreIcon,
  UsersIcon,
  WalletIcon,
  WrenchIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { ChartCard } from "@/components/dashboard/chart-card";
import { StatCard, type StatTone } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/feedback/empty-state";
import { BookingStatusBadge } from "@/components/feedback/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/features/auth/auth-provider";
import { runCommand } from "@/lib/api/client";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { formatDate, formatRelative, greetingKeyFor, hourInBusinessTimezone, toBusinessDateKey } from "@/lib/utils/format";

const sum = (o: Partial<Record<string, number>> | undefined, keys: readonly string[]) =>
  keys.reduce((a, k) => a + Math.max(0, o?.[k] ?? 0), 0);

const MINI_TONE: Record<StatTone, string> = {
  blue: "bg-primary-soft text-primary-soft-foreground",
  orange: "bg-primary-soft text-primary-soft-foreground",
  green: "bg-success-soft text-success-soft-foreground",
  amber: "bg-warning-soft text-warning-soft-foreground",
  navy: "bg-neutral-soft text-neutral-soft-foreground",
  purple: "bg-purple-soft text-purple-soft-foreground",
};

export function AdminDashboard() {
  const { t, locale } = useI18n();
  const { profile, getToken } = useAuth();
  const ready = !!profile;
  const has = (p: string) =>
    profile?.role === "admin" || (profile?.role === "staff" && profile.permissions.includes(p as never));
  const [{ today, from }] = useState(() => ({
    today: toBusinessDateKey(new Date()),
    from: toBusinessDateKey(new Date(Date.now() - 29 * 86_400_000)),
  }));
  const summary = useLiveDoc<DashboardAggregateDoc>(
    ready && has("dashboard.view") ? `dashboardAggregates/${AGGREGATE_DOC}` : null,
    [ready],
  );
  const daily = useLiveCollection<DailyRevenueDoc>(
    ready && has("dashboard.view") ? "dashboardAggregates" : null,
    [where("date", ">=", from), orderBy("date")],
    [ready, from],
    40,
  );
  const upcoming = useLiveCollection<BookingDoc>(
    ready && has("bookings.view") ? "bookings" : null,
    [where("preferredDate", ">=", today), orderBy("preferredDate")],
    [ready, today],
    30,
  );
  const activity = useLiveCollection<AuditLogDoc>(
    profile?.role === "admin" ? "auditLogs" : null,
    [orderBy("at", "desc")],
    [profile?.role],
    12,
  );
  const recentActivity = (activity.data ?? []).filter((a) => !a.hidden).slice(0, 8);
  const staff = useLiveCollection<StaffProfile>(
    ready && (has("staff.view") || has("services.assign") || has("bookings.update")) ? "staffProfiles" : null,
    [],
    [ready],
    100,
  );

  // Counters are rebuilt nightly; if they were never built (new project) or are stale, an admin's
  // visit rebuilds them once so the dashboard always shows real numbers instead of 0, 0, 0.
  const rebuildRequested = useRef(false);
  useEffect(() => {
    if (profile?.role !== "admin" || summary.status !== "success" || rebuildRequested.current) return;
    const rebuiltAt = (summary.data as { rebuiltAt?: { toDate(): Date } } | null)?.rebuiltAt?.toDate?.();
    if (summary.data && rebuiltAt && Date.now() - rebuiltAt.getTime() < 6 * 3_600_000) return;
    rebuildRequested.current = true;
    void (async () => {
      await runCommand("rebuildDashboardAggregates", {}, await getToken()).catch(() => null);
    })();
  }, [profile?.role, summary.status, summary.data, getToken]);

  const s = summary.data;
  const sb = s?.servicesByStatus;
  const bb = s?.bookingsByStatus;
  const days = useMemo(() => daily.data ?? [], [daily.data]);
  const todayRevenue = days.find((d) => d.date === today);
  const month = today.slice(0, 7);
  const monthRevenue = days
    .filter((d) => d.date.startsWith(month))
    .reduce((a, d) => a + (d.collectedPaise ?? 0) - (d.refundedPaise ?? 0), 0);
  const chart = useMemo(
    () =>
      days.slice(-14).map((d) => ({
        label: formatDate(`${d.date}T12:00:00+05:30`, locale, { day: "numeric", month: "short", year: undefined }),
        revenue: Math.round(((d.collectedPaise ?? 0) - (d.refundedPaise ?? 0)) / 100),
        bookings: d.bookings ?? 0,
      })),
    [days, locale],
  );
  const active = [
    "SERVICE_CREATED",
    "LAPTOP_RECEIVED",
    "INTAKE_COMPLETED",
    "ASSIGNED_TO_TECHNICIAN",
    "DIAGNOSIS_PENDING",
    "DIAGNOSIS_IN_PROGRESS",
    "DIAGNOSIS_COMPLETED",
    "ESTIMATE_PREPARED",
    "AWAITING_CUSTOMER_APPROVAL",
    "APPROVED",
    "REPAIR_PENDING",
    "REPAIR_IN_PROGRESS",
    "PARTS_REQUIRED",
    "PARTS_ORDERED",
    "PARTS_RECEIVED",
    "REPAIR_COMPLETED",
    "QUALITY_TESTING",
    "TESTING_FAILED",
    "TESTING_PASSED",
    "REOPENED",
    "ON_HOLD",
  ];
  const upcomingOpen = (upcoming.data ?? [])
    .filter((b) => ["NEW", "CONFIRMED", "RESCHEDULED", "RESCHEDULE_REQUESTED"].includes(b.status))
    .slice(0, 6);
  const greeting = t(greetingKeyFor(hourInBusinessTimezone(new Date())));

  // Only queues that need someone to act; each opens the list where that work is done.
  const operationalCards = [
    { id: "new", label: t("dashboard.stats.newBookings"), value: bb?.NEW ?? 0, icon: CalendarPlusIcon, tone: "orange" as const, href: "/admin/bookings" },
    { id: "confirmed", label: t("dashboard.stats.confirmed"), value: sum(bb, ["CONFIRMED", "RESCHEDULED"]), icon: CalendarCheck2Icon, tone: "green" as const, href: "/admin/calendar" },
    { id: "active", label: t("dashboard.stats.activeJobs"), value: sum(sb, active), icon: ClipboardListIcon, tone: "orange" as const, href: "/admin/services" },
    { id: "diag", label: t("dashboard.stats.awaitingDiagnosis"), value: sum(sb, ["ASSIGNED_TO_TECHNICIAN", "DIAGNOSIS_PENDING", "DIAGNOSIS_IN_PROGRESS"]), icon: StethoscopeIcon, tone: "blue" as const, href: "/admin/services" },
    { id: "approval", label: t("dashboard.stats.awaitingApproval"), value: sum(sb, ["AWAITING_CUSTOMER_APPROVAL"]), icon: HourglassIcon, tone: "amber" as const, href: "/admin/estimates" },
    { id: "repair", label: t("dashboard.stats.inRepair"), value: sum(sb, ["REPAIR_PENDING", "REPAIR_IN_PROGRESS"]), icon: WrenchIcon, tone: "blue" as const, href: "/admin/services" },
    { id: "parts", label: t("dashboard.stats.partsPending"), value: sum(sb, ["PARTS_REQUIRED", "PARTS_ORDERED"]), icon: PackageCheckIcon, tone: "amber" as const, href: "/admin/inventory" },
    { id: "ready", label: t("dashboard.stats.ready"), value: sum(sb, ["READY_FOR_COLLECTION", "PAYMENT_PENDING", "PARTIALLY_PAID", "PAID"]), icon: PackageCheckIcon, tone: "green" as const, href: "/admin/services" },
  ];

  // Work waiting for someone comes first; empty queues follow, dimmed, as "all clear".
  const sortedOperationalCards = [...operationalCards].sort((a, b) => Number(b.value > 0) - Number(a.value > 0));

  const activeStaffCount = (staff.data ?? []).filter((x) => x.status === "active").length;

  return (
    <PortalPage
      title={
        <span data-testid="dashboard-greeting">
          {t("dashboard.greetingLine", { greeting, name: profile?.displayName ?? "" })}
        </span>
      }
      description={t("dashboard.subtitle")}
      actions={
        <>
          <Button asChild variant="outline">
            <Link href="/admin/bookings">{t("nav.items.bookings")}</Link>
          </Button>
          <Button asChild variant="outline" data-testid="dashboard-invoice">
            <Link href="/admin/invoices/new">Invoice</Link>
          </Button>
          <Button asChild>
            <Link href="/admin/services/new">{t("register.button")}</Link>
          </Button>
        </>
      }
    >
      {/* Tier 1: Primary Financial Overview */}
      <section className="stagger-children grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label={t("dashboard.revenue")}>
        <StatCard
          label={t("dashboard.stats.todayRevenue")}
          value={<Money paise={(todayRevenue?.collectedPaise ?? 0) - (todayRevenue?.refundedPaise ?? 0)} />}
          icon={IndianRupeeIcon}
          tone="green"
        />
        <StatCard
          label={t("dashboard.stats.monthRevenue")}
          value={<Money paise={monthRevenue} />}
          icon={IndianRupeeIcon}
          tone="blue"
        />
        <StatCard
          label={t("dashboard.stats.outstanding")}
          value={<Money paise={Math.max(0, s?.outstandingPaise ?? 0)} />}
          icon={WalletIcon}
          tone="blue"
        />
        <StatCard
          label={t("dashboard.stats.dealerOutstanding")}
          value={<Money paise={s?.dealerOutstandingPaise ?? 0} />}
          icon={StoreIcon}
          tone="amber"
          hint={`${t("dashboard.stats.activeStaff")}: ${activeStaffCount} · ${t("dashboard.stats.dealers")}: ${s?.totals?.dealers ?? 0}`}
        />
      </section>

      {/* Tier 2: Compact Operations & Repair Pipeline Matrix */}
      <section aria-label={t("dashboard.title")}>
        <Card className="overflow-hidden">
          <div className="stagger-children grid grid-cols-2 divide-x divide-y divide-border sm:grid-cols-4">
            {sortedOperationalCards.map((c) => {
              const Icon = c.icon;
              const clear = summary.status !== "loading" && c.value === 0;
              return (
                <Link
                  key={c.id}
                  href={c.href}
                  data-testid={`stat-${c.id}`}
                  className={cn("flex flex-col justify-between gap-2.5 p-4 transition-colors duration-150 hover:bg-muted/35 focus-visible:bg-muted/45 focus-visible:outline-none", clear && "opacity-70")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="line-clamp-2 text-xs font-medium text-muted-foreground">
                      {c.label}
                    </span>
                    <span
                      className={cn(
                        "flex size-7 shrink-0 items-center justify-center rounded-md",
                        MINI_TONE[c.tone],
                      )}
                    >
                      <Icon className="size-3.5" aria-hidden="true" />
                    </span>
                  </div>
                  {clear ? (
                    <p className="text-sm font-medium text-success" data-slot="stat-value" data-value="0">
                      {t("dashboard.allClear")}
                    </p>
                  ) : (
                    <p
                      className="animate-count-in text-2xl leading-none font-semibold tracking-tight tabular-nums"
                      data-slot="stat-value"
                    >
                      {summary.status === "loading" ? <span className="inline-block h-6 w-10 animate-pulse rounded bg-muted" /> : c.value}
                    </p>
                  )}
                </Link>
              );
            })}
          </div>
        </Card>
      </section>

      {/* Tier 3: Charts & Status Distribution */}
      <div>
        <ChartCard
          title={t("dashboard.revenueTrend")}
          description={t("dashboard.revenueTrendHint")}
        >
          {chart.every((c) => c.revenue === 0 && c.bookings === 0) ? (
            <EmptyState size="compact" icon={IndianRupeeIcon} title={t("dashboard.noRevenue")} />
          ) : (
            <div className="h-64" aria-label={t("dashboard.revenueTrend")}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={chart} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                    width={56}
                  />
                  <Tooltip
                    cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                    contentStyle={{
                      background: "var(--popover)",
                      color: "var(--popover-foreground)",
                      border: "1px solid var(--border)",
                      borderRadius: 10,
                      fontSize: 12,
                      boxShadow: "var(--shadow-elevated)",
                    }}
                    labelStyle={{ color: "var(--muted-foreground)", fontWeight: 500 }}
                    itemStyle={{ color: "var(--popover-foreground)", fontWeight: 600 }}
                    formatter={(v) => [`₹${v}`, t("dashboard.revenue")]}
                  />
                  <Bar
                    dataKey="revenue"
                    fill="var(--chart-1)"
                    activeBar={{ fill: "var(--chart-2)" }}
                    radius={[5, 5, 0, 0]}
                    maxBarSize={30}
                    animationDuration={450}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>
      </div>

      {/* Tier 4: Live Operations Feeds */}
      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard
          title={t("dashboard.upcoming")}
          action={
            <Button asChild variant="link" size="sm">
              <Link href="/admin/calendar">{t("common.viewAll")}</Link>
            </Button>
          }
        >
          {upcomingOpen.length === 0 ? (
            <EmptyState size="compact" icon={CalendarCheck2Icon} title={t("dashboard.noUpcoming")} />
          ) : (
            <ul className="divide-y divide-border">
              {upcomingOpen.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">{b.customerName}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {b.preferredDate} · {b.preferredSlot} · {b.laptop.brand}
                    </p>
                  </div>
                  <BookingStatusBadge status={b.status} />
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
        <ChartCard title={t("dashboard.workload")}>
          {(staff.data ?? []).length === 0 ? (
            <EmptyState size="compact" icon={UsersIcon} title={t("dashboard.noStaff")} />
          ) : (
            <ul className="divide-y divide-border">
              {(staff.data ?? [])
                .filter((x) => x.status === "active")
                .sort((a, b) => (b.activeJobs ?? 0) - (a.activeJobs ?? 0))
                .slice(0, 8)
                .map((x) => {
                  const count = Math.max(0, x.activeJobs ?? 0);
                  return (
                    <li key={x.id} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
                      <span className="truncate font-medium">{x.name}</span>
                      <Badge tone={count > 0 ? "accent" : "neutral"} className="tabular-nums">
                        {count}
                      </Badge>
                    </li>
                  );
                })}
            </ul>
          )}
        </ChartCard>
        <ChartCard title={t("dashboard.activity")}>
          {recentActivity.length === 0 ? (
            <EmptyState size="compact" icon={ActivityIcon} title={t("dashboard.noActivity")} />
          ) : (
            <ul className="divide-y divide-border">
              {recentActivity.map((a) => (
                <li key={a.id} className="py-2.5 text-[13px]">
                  <p className="font-medium leading-snug">{a.summary}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {a.actor?.name} · {a.at ? formatRelative(a.at.toDate(), locale) : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
      </div>
    </PortalPage>
  );
}
