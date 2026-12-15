"use client";

import { AGGREGATE_DOC, SERVICE_STATUSES } from "@lsc/constants";
import type { BookingDoc, DailyRevenueDoc, DashboardAggregateDoc, ExpenseDoc, ServiceJobDoc, StaffProfile } from "@lsc/shared-types";
import { orderBy, where } from "firebase/firestore";
import {
  ActivityIcon,
  CheckCircle2Icon,
  CheckIcon,
  ClipboardListIcon,
  CopyIcon,
  ExternalLinkIcon,
  HistoryIcon,
  IndianRupeeIcon,
  LayersIcon,
  SearchCheckIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  TrendingUpIcon,
  WrenchIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { ChartCard } from "@/components/dashboard/chart-card";
import { StatCard } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/feedback/empty-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { BookingStatusBadge, ServiceStatusBadge } from "@/components/feedback/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { BRANDS_CATALOG, SERVICES_CATALOG } from "@/config/services-catalog";
import { ServicesTable, useReady } from "@/features/admin/operations";
import { useLiveCollection, useStaffProfiles, useLiveDoc } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDate, formatPhone, toBusinessDateKey } from "@/lib/utils/format";

/* ================================ analytics ================================ */

export function AdminAnalytics() {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const canView = has("reports.view");
  const [{ from }] = useState(() => ({ from: toBusinessDateKey(new Date(Date.now() - 29 * 86_400_000)) }));
  const summary = useLiveDoc<DashboardAggregateDoc>(ready && canView ? `dashboardAggregates/${AGGREGATE_DOC}` : null, [ready, canView]);
  const daily = useLiveCollection<DailyRevenueDoc>(
    ready && canView ? "dashboardAggregates" : null,
    [where("date", ">=", from), orderBy("date")],
    [ready, canView, from],
    40,
  );
  const jobs = useLiveCollection<ServiceJobDoc>(ready && canView ? "serviceJobs" : null, [orderBy("updatedAt", "desc")], [ready, canView], 250);
  const expenses = useLiveCollection<ExpenseDoc>(ready && canView ? "expenses" : null, [orderBy("date", "desc")], [ready, canView], 200);
  const staff = useStaffProfiles<StaffProfile>(ready && canView ? "staffProfiles" : null, [], [ready, canView], 100);

  const days = useMemo(() => daily.data ?? [], [daily.data]);
  const total30dRevenuePaise = days.reduce((a, d) => a + (d.collectedPaise ?? 0) - (d.refundedPaise ?? 0), 0);
  const total30dExpensesPaise = (expenses.data ?? [])
    .filter((e) => e.date >= from && !e.voided)
    .reduce((a, e) => a + (e.amountPaise ?? 0), 0);
  const total30dBookings = days.reduce((a, d) => a + (d.bookings ?? 0), 0);
  const totalJobs = (jobs.data ?? []).length;
  const completedCount = (jobs.data ?? []).filter((j) => ["DELIVERED", "CLOSED", "REPAIR_COMPLETED", "READY_FOR_COLLECTION"].includes(j.status)).length;
  const completionRate = totalJobs ? Math.round((completedCount / totalJobs) * 100) : 0;

  const chartData = useMemo(
    () =>
      days.slice(-14).map((d) => ({
        label: formatDate(`${d.date}T12:00:00+05:30`, locale, { day: "numeric", month: "short", year: undefined }),
        revenue: Math.round(((d.collectedPaise ?? 0) - (d.refundedPaise ?? 0)) / 100),
        bookings: d.bookings ?? 0,
      })),
    [days, locale],
  );

  const brandBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const j of jobs.data ?? []) {
      const b = j.laptop?.brand || "Other";
      map.set(b, (map.get(b) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  }, [jobs.data]);

  const techLoad = useMemo(() => {
    const activeSet = new Set(["SERVICE_CREATED", "LAPTOP_RECEIVED", "INTAKE_COMPLETED", "ASSIGNED_TO_TECHNICIAN", "DIAGNOSIS_PENDING", "DIAGNOSIS_IN_PROGRESS", "DIAGNOSIS_COMPLETED", "ESTIMATE_PREPARED", "AWAITING_CUSTOMER_APPROVAL", "APPROVED", "REPAIR_PENDING", "REPAIR_IN_PROGRESS", "PARTS_REQUIRED", "PARTS_ORDERED", "PARTS_RECEIVED", "QUALITY_TESTING"]);
    const counts = new Map<string, { name: string; active: number; delivered: number }>();
    for (const s of staff.data ?? []) counts.set(s.id, { name: s.name, active: 0, delivered: 0 });
    for (const j of jobs.data ?? []) {
      if (!j.assignedTechnicianId) continue;
      const entry = counts.get(j.assignedTechnicianId) ?? { name: j.assignedTechnicianName ?? "Technician", active: 0, delivered: 0 };
      if (activeSet.has(j.status)) entry.active += 1;
      if (j.status === "DELIVERED" || j.status === "CLOSED") entry.delivered += 1;
      counts.set(j.assignedTechnicianId, entry);
    }
    return Array.from(counts.values()).sort((a, b) => b.active - a.active);
  }, [jobs.data, staff.data]);

  const sb = summary.data?.servicesByStatus;
  const statusBreakdown = SERVICE_STATUSES.map((st) => ({ st, n: Math.max(0, sb?.[st] ?? 0) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);

  return (
    <PortalPage
      title={t("nav.items.analytics")}
      description={t("analytics.description")}
      actions={
        <Button asChild variant="outline">
          <Link href="/admin/reports">{t("nav.items.reports")}</Link>
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("analytics.revenue30d")} value={<Money paise={total30dRevenuePaise} />} icon={IndianRupeeIcon} tone="green" />
        <StatCard label={t("analytics.expenses30d")} value={<Money paise={total30dExpensesPaise} />} icon={TrendingUpIcon} tone="amber" />
        <StatCard label={t("analytics.bookings30d")} value={total30dBookings} icon={ClipboardListIcon} tone="blue" />
        <StatCard label={t("analytics.completionRate")} value={`${completionRate}%`} icon={WrenchIcon} tone="blue" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard title={t("analytics.revenueTrend")} description={t("analytics.last14Days")}>
          {chartData.every((c) => c.revenue === 0 && c.bookings === 0) ? (
            <EmptyState size="compact" icon={IndianRupeeIcon} title={t("analytics.noData")} />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={chartData} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                  <YAxis tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} width={56} />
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
                  <Bar dataKey="revenue" fill="var(--chart-1)" activeBar={{ fill: "var(--chart-2)" }} radius={[5, 5, 0, 0]} maxBarSize={30} animationDuration={450} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>

        <Card>
          <CardHeader>
            <CardTitle>{t("analytics.topBrands")}</CardTitle>
            <CardDescription>{t("analytics.topBrandsHint")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {brandBreakdown.length === 0 ? (
              <EmptyState size="compact" icon={LayersIcon} title={t("analytics.noData")} />
            ) : (
              brandBreakdown.map(([brand, count], idx) => {
                const maxCount = Math.max(1, brandBreakdown[0]?.[1] ?? 1);
                return (
                  <div key={brand} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{brand}</span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-muted-foreground">{count}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className={`animate-bar-grow h-1.5 rounded-full ${idx === 0 ? "bg-primary" : "bg-chart-1"}`}
                        style={{ width: `${(count / maxCount) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("analytics.technicianWorkload")}</CardTitle>
            <CardDescription>{t("analytics.technicianWorkloadHint")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {techLoad.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("analytics.noData")}</p>
            ) : (
              techLoad.map((row) => (
                <div key={row.name} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
                  <span className="font-medium">{row.name}</span>
                  <div className="flex items-center gap-2 text-xs">
                    <Badge tone="info">{row.active} {t("analytics.activeJobs")}</Badge>
                    <Badge tone="success">{row.delivered} {t("analytics.deliveredJobs")}</Badge>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("analytics.statusDistribution")}</CardTitle>
            <CardDescription>{t("analytics.statusDistributionHint")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {statusBreakdown.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("analytics.noData")}</p>
            ) : (
              statusBreakdown.map(({ st, n }) => (
                <div key={st} className="flex items-center justify-between text-sm">
                  <ServiceStatusBadge status={st} />
                  <span className="font-mono font-medium tabular-nums">{n}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </PortalPage>
  );
}

/* =========================== repair tracking desk ========================== */

export function AdminRepairTracking() {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const jobs = useLiveCollection<ServiceJobDoc>(
    ready && has("services.viewAll") ? "serviceJobs" : null,
    [orderBy("updatedAt", "desc")],
    [ready],
    200,
  );
  const bookings = useLiveCollection<BookingDoc>(
    ready && has("bookings.view") ? "bookings" : null,
    [orderBy("createdAt", "desc")],
    [ready],
    200,
  );

  const q = query.trim().toLowerCase();
  const matchedJobs = useMemo(
    () =>
      (jobs.data ?? []).filter((j) =>
        !q
          ? true
          : `${j.repairId ?? ""} ${j.code} ${j.customerName} ${j.customerPhone} ${j.laptop.brand} ${j.laptop.model}`
              .toLowerCase()
              .includes(q),
      ),
    [jobs.data, q],
  );
  const matchedBookings = useMemo(
    () =>
      (bookings.data ?? []).filter(
        (b) =>
          !b.serviceId &&
          (!q
            ? true
            : `${b.repairId ?? ""} ${b.code} ${b.customerName} ${b.customerPhone} ${b.laptop.brand} ${b.laptop.model}`
                .toLowerCase()
                .includes(q)),
      ),
    [bookings.data, q],
  );

  const copyTrackingLink = async (repairId: string) => {
    try {
      const url = `${window.location.origin}/track?id=${encodeURIComponent(repairId)}`;
      await navigator.clipboard.writeText(url);
      setCopiedId(repairId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard unavailable.
    }
  };

  return (
    <PortalPage
      title={t("nav.items.repairTracking")}
      description={t("trackingDesk.description")}
      actions={
        <Button asChild variant="outline">
          <Link href="/track" target="_blank">
            <ExternalLinkIcon className="size-4" /> {t("trackingDesk.openPublic")}
          </Link>
        </Button>
      }
    >
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <SearchCheckIcon className="size-4 text-primary" /> {t("trackingDesk.recoveryTitle")}
          </CardTitle>
          <CardDescription>{t("trackingDesk.recoveryHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("trackingDesk.searchPlaceholder")}
            className="max-w-lg"
            data-testid="tracking-desk-search"
          />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("nav.items.services")} ({matchedJobs.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {matchedJobs.slice(0, 25).map((j) => (
              <div key={j.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3.5 text-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-primary">{j.repairId ?? "—"}</span>
                    <span className="font-mono text-xs text-muted-foreground">{j.code}</span>
                    <ServiceStatusBadge status={j.status} />
                  </div>
                  <p className="mt-1 font-medium text-foreground">
                    {j.customerName} · {formatPhone(j.customerPhone)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {j.laptop.brand} {j.laptop.model}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {j.repairId ? (
                    <Button size="sm" variant="outline" onClick={() => void copyTrackingLink(j.repairId!)}>
                      {copiedId === j.repairId ? <CheckIcon className="size-3.5 text-success" /> : <CopyIcon className="size-3.5" />}
                      {copiedId === j.repairId ? t("booking.copiedRepairId") : t("trackingDesk.copyLink")}
                    </Button>
                  ) : null}
                  <Button asChild size="sm" variant="ghost">
                    <Link href={`/admin/services/${j.id}`}>{t("common.open")}</Link>
                  </Button>
                </div>
              </div>
            ))}
            {matchedJobs.length === 0 ? <p className="text-sm text-muted-foreground">{t("trackingDesk.noResults")}</p> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("nav.items.bookings")} ({matchedBookings.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {matchedBookings.slice(0, 25).map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3.5 text-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-primary">{b.repairId ?? "—"}</span>
                    <span className="font-mono text-xs text-muted-foreground">{b.code}</span>
                    <BookingStatusBadge status={b.status} />
                  </div>
                  <p className="mt-1 font-medium text-foreground">
                    {b.customerName} · {formatPhone(b.customerPhone)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {b.laptop.brand} {b.laptop.model} · {formatDate(`${b.preferredDate}T12:00:00+05:30`, locale)} {b.preferredSlot}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {b.repairId ? (
                    <Button size="sm" variant="outline" onClick={() => void copyTrackingLink(b.repairId!)}>
                      {copiedId === b.repairId ? <CheckIcon className="size-3.5 text-success" /> : <CopyIcon className="size-3.5" />}
                      {copiedId === b.repairId ? t("booking.copiedRepairId") : t("trackingDesk.copyLink")}
                    </Button>
                  ) : null}
                  <Button asChild size="sm" variant="ghost">
                    <Link href={`/admin/bookings?id=${b.id}`}>{t("common.open")}</Link>
                  </Button>
                </div>
              </div>
            ))}
            {matchedBookings.length === 0 ? <p className="text-sm text-muted-foreground">{t("trackingDesk.noResults")}</p> : null}
          </CardContent>
        </Card>
      </div>
    </PortalPage>
  );
}

/* ============================= service history ============================= */

const HISTORY_STATUSES = ["DELIVERED", "CLOSED", "CANCELLED", "REJECTED", "UNREPAIRABLE"] as const;

export function AdminServiceHistory() {
  const { t } = useI18n();
  return (
    <ServicesTable
      constraints={[orderBy("updatedAt", "desc")]}
      deps={["history"]}
      basePath="/admin/services"
      title={t("nav.items.serviceHistory")}
      description={t("serviceHistory.description")}
      statuses={HISTORY_STATUSES}
      actions={
        <Button asChild variant="outline">
          <Link href="/admin/services">
            <HistoryIcon className="size-4" /> {t("nav.items.services")}
          </Link>
        </Button>
      }
    />
  );
}

/* =========================== services & brands ============================= */

export function AdminCatalog() {
  const { t } = useI18n();
  return (
    <PortalPage
      title={t("nav.items.catalog")}
      description={t("catalogAdmin.description")}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/services" target="_blank">
              <ExternalLinkIcon className="size-4" /> {t("catalogAdmin.viewServices")}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/admin/refurbished">{t("nav.items.refurbished")}</Link>
          </Button>
        </div>
      }
    >
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <LayersIcon className="size-4 text-primary" /> {t("catalogAdmin.servicesHeading", { count: SERVICES_CATALOG.length })}
          </CardTitle>
          <CardDescription>{t("catalogAdmin.servicesHint")}</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {SERVICES_CATALOG.map((svc) => (
            <div key={svc.slug} className="flex flex-col justify-between rounded-xl border border-border p-4 text-sm">
              <div>
                <p className="font-semibold text-foreground">{svc.title}</p>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{svc.summary}</p>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5 text-xs">
                <Badge tone="neutral">{t(`categories.${svc.bookingCategory}` as TranslationKey)}</Badge>
                <Link href={`/services/${svc.slug}`} target="_blank" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                  {t("catalogAdmin.openPage")} <ExternalLinkIcon className="size-3" />
                </Link>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("catalogAdmin.brandsHeading", { count: BRANDS_CATALOG.length })}</CardTitle>
          <CardDescription>{t("catalogAdmin.brandsHint")}</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {BRANDS_CATALOG.map((brand) => (
            <div key={brand.slug} className="flex flex-col justify-between rounded-xl border border-border p-4 text-sm">
              <div>
                <p className="font-semibold text-foreground">{brand.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">{brand.series}</p>
              </div>
              <Link href={`/brands/${brand.slug}`} target="_blank" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                {t("catalogAdmin.openPage")} <ExternalLinkIcon className="size-3" />
              </Link>
            </div>
          ))}
        </CardContent>
      </Card>
    </PortalPage>
  );
}

/* =========================== integration status ============================ */

interface HealthResponse {
  ok: boolean;
  data?: {
    status?: string;
    firebase?: {
      clientConfigured?: boolean;
      adminConfigured?: boolean;
      projectId?: string | null;
      adminSource?: string | null;
      adminProblems?: string[];
    };
    whatsapp?: {
      configured?: boolean;
    };
    time?: string;
  };
}

export function AdminSystemStatus() {
  const { t } = useI18n();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    void fetch("/api/health", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: HealthResponse) => {
        if (live) setHealth(data);
      })
      .catch(() => {
        if (live) setHealth({ ok: false });
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, []);

  const fb = health?.data?.firebase;
  const wa = health?.data?.whatsapp;

  const checks = [
    {
      label: t("systemStatus.firebaseClient"),
      ok: !!fb?.clientConfigured,
      detail: fb?.clientConfigured
        ? `${t("systemStatus.connected")}${fb.projectId ? ` (${fb.projectId})` : ""}`
        : t("systemStatus.missingConfig"),
    },
    {
      label: t("systemStatus.firebaseAdmin"),
      ok: !!fb?.adminConfigured,
      detail: fb?.adminConfigured
        ? `${t("systemStatus.connected")}${fb.adminSource ? ` (${fb.adminSource})` : ""}`
        : t("systemStatus.missingAdminCreds"),
    },
    {
      label: t("systemStatus.whatsappApi"),
      ok: !!wa?.configured,
      detail: wa?.configured ? t("systemStatus.connected") : t("systemStatus.optionalUnconfigured"),
    },
    {
      label: t("systemStatus.otpRemoved"),
      ok: true,
      detail: t("systemStatus.repairIdActive"),
    },
  ];

  return (
    <PortalPage
      title={t("nav.items.integrationStatus")}
      description={t("systemStatus.description")}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/admin/settings">{t("nav.items.settings")}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/setup">{t("systemStatus.onboardingPage")}</Link>
          </Button>
        </div>
      }
    >
      {loading ? (
        <LoadingSkeleton variant="cards" rows={4} label={t("common.loading")} />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {checks.map((item) => (
            <Card key={item.label}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  <ActivityIcon className="size-4 text-primary" /> {item.label}
                </CardTitle>
                <Badge tone={item.ok ? "success" : "warning"}>
                  {item.ok ? <CheckCircle2Icon className="mr-1 size-3" /> : <ShieldAlertIcon className="mr-1 size-3" />}
                  {item.ok ? t("systemStatus.ready") : t("systemStatus.needsAttention")}
                </Badge>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground">{item.detail}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheckIcon className="size-4 text-primary" /> {t("systemStatus.securitySummary")}
          </CardTitle>
          <CardDescription>{t("systemStatus.securitySummaryHint")}</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          <p>• {t("systemStatus.checks.0" as TranslationKey)}</p>
          <p>• {t("systemStatus.checks.1" as TranslationKey)}</p>
          <p>• {t("systemStatus.checks.2" as TranslationKey)}</p>
          <p>• {t("systemStatus.checks.3" as TranslationKey)}</p>
        </CardContent>
      </Card>
    </PortalPage>
  );
}
