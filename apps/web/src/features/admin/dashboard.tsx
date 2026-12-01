"use client";

import { AGGREGATE_DOC, SERVICE_STATUSES } from "@lsc/constants";
import type { AuditLogDoc, BookingDoc, DailyRevenueDoc, DashboardAggregateDoc, StaffProfile } from "@lsc/shared-types";
import { orderBy, where } from "firebase/firestore";
import { ActivityIcon, CalendarCheck2Icon, CalendarPlusIcon, ClipboardListIcon, HourglassIcon, IndianRupeeIcon, PackageCheckIcon, StethoscopeIcon, StoreIcon, UsersIcon, WalletIcon, WrenchIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { ChartCard } from "@/components/dashboard/chart-card";
import { StatCard } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/feedback/empty-state";
import { BookingStatusBadge } from "@/components/feedback/status-badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import { formatDate, formatRelative, greetingKeyFor, hourInBusinessTimezone, toBusinessDateKey } from "@/lib/utils/format";

const sum = (o: Partial<Record<string, number>> | undefined, keys: readonly string[]) => keys.reduce((a, k) => a + Math.max(0, o?.[k] ?? 0), 0);

export function AdminDashboard() {
  const { t, locale } = useI18n();
  const { profile } = useAuth();
  const ready = !!profile;
  const has = (p: string) => profile?.role === "admin" || (profile?.role === "staff" && profile.permissions.includes(p as never));
  const [{ today, from }] = useState(() => ({ today: toBusinessDateKey(new Date()), from: toBusinessDateKey(new Date(Date.now() - 29 * 86_400_000)) }));
  const summary = useLiveDoc<DashboardAggregateDoc>(ready && has("dashboard.view") ? `dashboardAggregates/${AGGREGATE_DOC}` : null, [ready]);
  const daily = useLiveCollection<DailyRevenueDoc>(ready && has("dashboard.view") ? "dashboardAggregates" : null, [where("date", ">=", from), orderBy("date")], [ready, from], 40);
  const upcoming = useLiveCollection<BookingDoc>(ready && has("bookings.view") ? "bookings" : null, [where("preferredDate", ">=", today), orderBy("preferredDate")], [ready, today], 30);
  const activity = useLiveCollection<AuditLogDoc>(profile?.role === "admin" ? "auditLogs" : null, [orderBy("at", "desc")], [profile?.role], 8);
  const staff = useLiveCollection<StaffProfile>(ready && (has("staff.view") || has("services.assign") || has("bookings.update")) ? "staffProfiles" : null, [], [ready], 100);

  const s = summary.data;
  const sb = s?.servicesByStatus;
  const bb = s?.bookingsByStatus;
  const days = useMemo(() => daily.data ?? [], [daily.data]);
  const todayRevenue = days.find((d) => d.date === today);
  const month = today.slice(0, 7);
  const monthRevenue = days.filter((d) => d.date.startsWith(month)).reduce((a, d) => a + (d.collectedPaise ?? 0) - (d.refundedPaise ?? 0), 0);
  const chart = useMemo(() => days.slice(-14).map((d) => ({ label: formatDate(`${d.date}T12:00:00+05:30`, locale, { day: "numeric", month: "short", year: undefined }), revenue: Math.round(((d.collectedPaise ?? 0) - (d.refundedPaise ?? 0)) / 100), bookings: d.bookings ?? 0 })), [days, locale]);
  const distribution = SERVICE_STATUSES.map((st) => ({ st, n: Math.max(0, sb?.[st] ?? 0) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const maxDist = Math.max(1, ...distribution.map((d) => d.n));
  const active = ["SERVICE_CREATED", "LAPTOP_RECEIVED", "INTAKE_COMPLETED", "ASSIGNED_TO_TECHNICIAN", "DIAGNOSIS_PENDING", "DIAGNOSIS_IN_PROGRESS", "DIAGNOSIS_COMPLETED", "ESTIMATE_PREPARED", "AWAITING_CUSTOMER_APPROVAL", "APPROVED", "REPAIR_PENDING", "REPAIR_IN_PROGRESS", "PARTS_REQUIRED", "PARTS_ORDERED", "PARTS_RECEIVED", "REPAIR_COMPLETED", "QUALITY_TESTING", "TESTING_FAILED", "TESTING_PASSED", "REOPENED", "ON_HOLD"];
  const upcomingOpen = (upcoming.data ?? []).filter((b) => ["NEW", "CONFIRMED", "RESCHEDULED", "RESCHEDULE_REQUESTED"].includes(b.status)).slice(0, 6);
  const greeting = t(greetingKeyFor(hourInBusinessTimezone(new Date())));

  const cards = [
    { id: "bookings", label: t("dashboard.stats.totalBookings"), value: s?.totals?.bookings ?? 0, icon: CalendarCheck2Icon, tone: "blue" as const },
    { id: "new", label: t("dashboard.stats.newBookings"), value: bb?.NEW ?? 0, icon: CalendarPlusIcon, tone: "amber" as const },
    { id: "confirmed", label: t("dashboard.stats.confirmed"), value: sum(bb, ["CONFIRMED", "RESCHEDULED"]), icon: CalendarCheck2Icon, tone: "green" as const },
    { id: "active", label: t("dashboard.stats.activeJobs"), value: sum(sb, active), icon: ClipboardListIcon, tone: "navy" as const },
    { id: "diag", label: t("dashboard.stats.awaitingDiagnosis"), value: sum(sb, ["ASSIGNED_TO_TECHNICIAN", "DIAGNOSIS_PENDING", "DIAGNOSIS_IN_PROGRESS"]), icon: StethoscopeIcon, tone: "blue" as const },
    { id: "approval", label: t("dashboard.stats.awaitingApproval"), value: sum(sb, ["AWAITING_CUSTOMER_APPROVAL"]), icon: HourglassIcon, tone: "amber" as const },
    { id: "repair", label: t("dashboard.stats.inRepair"), value: sum(sb, ["REPAIR_PENDING", "REPAIR_IN_PROGRESS"]), icon: WrenchIcon, tone: "blue" as const },
    { id: "parts", label: t("dashboard.stats.partsPending"), value: sum(sb, ["PARTS_REQUIRED", "PARTS_ORDERED"]), icon: PackageCheckIcon, tone: "amber" as const },
    { id: "testing", label: t("dashboard.stats.testingPending"), value: sum(sb, ["REPAIR_COMPLETED", "QUALITY_TESTING", "TESTING_FAILED"]), icon: ActivityIcon, tone: "navy" as const },
    { id: "ready", label: t("dashboard.stats.ready"), value: sum(sb, ["READY_FOR_COLLECTION", "PAYMENT_PENDING", "PARTIALLY_PAID", "PAID"]), icon: PackageCheckIcon, tone: "green" as const },
    { id: "completed", label: t("dashboard.stats.completed"), value: s?.totals?.completedServices ?? 0, icon: PackageCheckIcon, tone: "green" as const },
    { id: "customers", label: t("dashboard.stats.customers"), value: s?.totals?.customers ?? 0, icon: UsersIcon, tone: "blue" as const },
  ];

  return (
    <PortalPage
      title={<span data-testid="dashboard-greeting">{t("dashboard.greetingLine", { greeting, name: profile?.displayName ?? "" })}</span>}
      description={t("dashboard.subtitle")}
      actions={
        <>
          {has("bookings.view") ? <Button asChild variant="outline"><Link href="/admin/bookings">{t("nav.items.bookings")}</Link></Button> : null}
          {has("services.create") ? <Button asChild><Link href="/admin/services?walkIn=1">{t("services.registerWalkIn")}</Link></Button> : null}
        </>
      }
    >
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-label={t("dashboard.title")}>
        {cards.map((c) => (
          <StatCard key={c.id} testId={`stat-${c.id}`} label={c.label} value={summary.status === "loading" ? "…" : c.value} icon={c.icon} tone={c.tone} className="p-4" />
        ))}
      </section>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("dashboard.stats.todayRevenue")} value={<Money paise={(todayRevenue?.collectedPaise ?? 0) - (todayRevenue?.refundedPaise ?? 0)} />} icon={IndianRupeeIcon} tone="green" className="p-4" />
        <StatCard label={t("dashboard.stats.monthRevenue")} value={<Money paise={monthRevenue} />} icon={IndianRupeeIcon} tone="green" className="p-4" />
        <StatCard label={t("dashboard.stats.outstanding")} value={<Money paise={Math.max(0, s?.outstandingPaise ?? 0)} />} icon={WalletIcon} tone="amber" className="p-4" />
        <StatCard label={t("dashboard.stats.dealerOutstanding")} value={<Money paise={s?.dealerOutstandingPaise ?? 0} />} icon={StoreIcon} tone="amber" className="p-4" hint={`${t("dashboard.stats.activeStaff")}: ${(staff.data ?? []).filter((x) => x.status === "active").length} · ${t("dashboard.stats.dealers")}: ${s?.totals?.dealers ?? 0}`} />
      </section>
      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard className="xl:col-span-2" title={t("dashboard.revenueTrend")} description={t("dashboard.revenueTrendHint")}>
          {chart.every((c) => c.revenue === 0 && c.bookings === 0) ? (
            <EmptyState size="compact" icon={IndianRupeeIcon} title={t("dashboard.noRevenue")} />
          ) : (
            <div className="h-64" aria-label={t("dashboard.revenueTrend")}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={chart} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                  <YAxis tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} width={56} />
                  <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.6 }} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12 }} formatter={(v) => [`₹${v}`, t("dashboard.revenue")]} />
                  <Bar dataKey="revenue" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>
        <ChartCard title={t("dashboard.statusDistribution")}>
          {distribution.length === 0 ? (
            <EmptyState size="compact" icon={ClipboardListIcon} title={t("dashboard.noServices")} />
          ) : (
            <ul className="space-y-2.5" data-testid="status-distribution">
              {distribution.slice(0, 10).map((d) => (
                <li key={d.st}>
                  <div className="mb-1 flex justify-between text-[13px]">
                    <span>{t(`status.service.${d.st}`)}</span>
                    <span className="font-semibold tabular-nums">{d.n}</span>
                  </div>
                  <div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-chart-1" style={{ width: `${(d.n / maxDist) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard title={t("dashboard.upcoming")} action={<Button asChild variant="link" size="sm"><Link href="/admin/calendar">{t("common.viewAll")}</Link></Button>}>
          {upcomingOpen.length === 0 ? <EmptyState size="compact" icon={CalendarCheck2Icon} title={t("dashboard.noUpcoming")} /> : (
            <ul className="divide-y divide-border">
              {upcomingOpen.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">{b.customerName}</p>
                    <p className="text-xs text-muted-foreground">{b.preferredDate} · {b.preferredSlot} · {b.laptop.brand}</p>
                  </div>
                  <BookingStatusBadge status={b.status} />
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
        <ChartCard title={t("dashboard.workload")}>
          {(staff.data ?? []).length === 0 ? <EmptyState size="compact" icon={UsersIcon} title={t("dashboard.noStaff")} /> : (
            <ul className="space-y-2">
              {(staff.data ?? []).filter((x) => x.status === "active").sort((a, b) => (b.activeJobs ?? 0) - (a.activeJobs ?? 0)).slice(0, 8).map((x) => (
                <li key={x.id} className="flex items-center justify-between text-[13px]"><span>{x.name}</span><span className="font-semibold tabular-nums">{Math.max(0, x.activeJobs ?? 0)}</span></li>
              ))}
            </ul>
          )}
        </ChartCard>
        <ChartCard title={t("dashboard.activity")}>
          {(activity.data ?? []).length === 0 ? <EmptyState size="compact" icon={ActivityIcon} title={t("dashboard.noActivity")} /> : (
            <ul className="space-y-3">
              {(activity.data ?? []).map((a) => (
                <li key={a.id} className="text-[13px]">
                  <p className="font-medium">{a.summary}</p>
                  <p className="text-xs text-muted-foreground">{a.actor?.name} · {a.at ? formatRelative(a.at.toDate(), locale) : ""}</p>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
      </div>
    </PortalPage>
  );
}
