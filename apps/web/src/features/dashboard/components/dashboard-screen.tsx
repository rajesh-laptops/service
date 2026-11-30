"use client";

import {
  CalendarCheck2Icon,
  CalendarPlusIcon,
  CheckCircle2Icon,
  ClipboardListIcon,
  HourglassIcon,
  LaptopIcon,
  MessageCircleIcon,
  PackageCheckIcon,
  StoreIcon,
  UserPlusIcon,
  UserCogIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import type { ActivityLogEntry } from "@lsc/shared-types";
import { ActivityFeed, type ActivityItem } from "@/components/dashboard/activity-feed";
import { ChartCard } from "@/components/dashboard/chart-card";
import { QuickActionCard } from "@/components/dashboard/quick-action-card";
import { StatCard } from "@/components/dashboard/stat-card";
import { DemoToggle } from "@/components/feedback/demo-toggle";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { BookingStatusBadge } from "@/components/feedback/status-badge";
import { PageContainer } from "@/components/layouts/page-container";
import { PageHeader } from "@/components/layouts/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConnectionStatus } from "@/components/whatsapp/connection-status";
import { useDemoMode } from "@/features/demo/demo-mode";
import { useWhatsAppStatus } from "@/features/whatsapp/hooks/use-whatsapp-status";
import { useDataSource } from "@/hooks/use-data-source";
import { useAsyncResource } from "@/lib/data/use-async-resource";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import {
  formatDateTime,
  formatLongDate,
  formatRelative,
  formatTime,
  greetingKeyFor,
  hourInBusinessTimezone,
} from "@/lib/utils/format";
import { getDashboardSnapshot } from "../api/dashboard-repository";
import {
  bookingsPerDay,
  computeDashboardMetrics,
  statusDistribution,
  upcomingAppointments,
} from "../model/metrics";
import { BookingOverviewChart } from "./booking-overview-chart";
import { StatusDistribution } from "./status-distribution";

const QUICK_ACTIONS: {
  href: string;
  icon: LucideIcon;
  title: TranslationKey;
  description: TranslationKey;
}[] = [
  {
    href: "/admin/services?action=create",
    icon: LaptopIcon,
    title: "dashboard.actions.registerLaptop",
    description: "dashboard.actions.registerLaptopDescription",
  },
  {
    href: "/admin/bookings?action=create",
    icon: CalendarPlusIcon,
    title: "dashboard.actions.createBooking",
    description: "dashboard.actions.createBookingDescription",
  },
  {
    href: "/admin/customers?action=create",
    icon: UserPlusIcon,
    title: "dashboard.actions.addCustomer",
    description: "dashboard.actions.addCustomerDescription",
  },
  {
    href: "/admin/staff?action=create",
    icon: UserCogIcon,
    title: "dashboard.actions.addStaff",
    description: "dashboard.actions.addStaffDescription",
  },
  {
    href: "/admin/dealers?action=create",
    icon: StoreIcon,
    title: "dashboard.actions.addDealer",
    description: "dashboard.actions.addDealerDescription",
  },
];

const ACTIVITY_ICON: Record<
  ActivityLogEntry["type"],
  { icon: LucideIcon; tone: ActivityItem["tone"] }
> = {
  booking_created: { icon: CalendarPlusIcon, tone: "blue" },
  booking_updated: { icon: CalendarCheck2Icon, tone: "blue" },
  service_registered: { icon: LaptopIcon, tone: "neutral" },
  service_status_changed: { icon: WrenchIcon, tone: "amber" },
  customer_created: { icon: UserPlusIcon, tone: "green" },
  staff_created: { icon: UserCogIcon, tone: "neutral" },
  dealer_created: { icon: StoreIcon, tone: "neutral" },
  whatsapp_sent: { icon: MessageCircleIcon, tone: "green" },
  settings_updated: { icon: CheckCircle2Icon, tone: "neutral" },
};

export function DashboardScreen() {
  const { t, locale } = useI18n();
  const source = useDataSource();
  const { enabled: demo } = useDemoMode();
  const snapshot = useAsyncResource(() => getDashboardSnapshot(source), [source]);
  const whatsapp = useWhatsAppStatus();
  const now = useMemo(() => new Date(), []);

  const greeting = t(greetingKeyFor(hourInBusinessTimezone(now)));
  const data = snapshot.status === "success" ? snapshot.data : null;
  const metrics = data ? computeDashboardMetrics(data.bookings, data.serviceJobs, now) : null;
  const hint = demo ? t("dashboard.stats.fromDemo") : t("dashboard.stats.noRecords");
  const statHint = (n: number | undefined) =>
    n ? (demo ? hint : undefined) : t("dashboard.stats.noRecords");

  const activity: ActivityItem[] = (data?.activity ?? []).map((a) => ({
    id: a.id,
    icon: ACTIVITY_ICON[a.type].icon,
    tone: ACTIVITY_ICON[a.type].tone,
    title: a.message,
    meta: `${a.actorName} · ${formatRelative(a.at, locale, now)}`,
  }));
  const upcoming = data ? upcomingAppointments(data.bookings, now) : [];

  return (
    <PageContainer>
      <PageHeader
        eyebrow={formatLongDate(now, locale)}
        title={
          <span data-testid="dashboard-greeting">
            {t("dashboard.greetingWithName", { greeting, name: t("nav.admin") })}
          </span>
        }
        description={t("dashboard.subtitle")}
        actions={
          <>
            <DemoToggle />
            <Button asChild variant="outline">
              <Link href="/admin/bookings?action=create">
                <CalendarPlusIcon /> {t("dashboard.actions.createBooking")}
              </Link>
            </Button>
            <Button asChild>
              <Link href="/admin/services?action=create">
                <LaptopIcon /> {t("dashboard.actions.registerLaptop")}
              </Link>
            </Button>
          </>
        }
      />

      {snapshot.status === "error" ? (
        <Card>
          <ErrorState onRetry={snapshot.reload} />
        </Card>
      ) : (
        <>
          <section
            aria-label={t("dashboard.title")}
            className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            {snapshot.status === "loading" ? (
              <LoadingSkeleton
                variant="cards"
                rows={4}
                className="col-span-full [&>div]:xl:grid-cols-4"
              />
            ) : (
              <>
                <StatCard
                  testId="stat-todays-bookings"
                  label={t("dashboard.stats.todaysBookings")}
                  value={metrics!.todaysBookings}
                  icon={CalendarCheck2Icon}
                  tone="blue"
                  hint={statHint(metrics!.todaysBookings)}
                />
                <StatCard
                  testId="stat-active-jobs"
                  label={t("dashboard.stats.activeJobs")}
                  value={metrics!.activeJobs}
                  icon={ClipboardListIcon}
                  tone="navy"
                  hint={statHint(metrics!.activeJobs)}
                />
                <StatCard
                  testId="stat-waiting-approval"
                  label={t("dashboard.stats.waitingApproval")}
                  value={metrics!.waitingApproval}
                  icon={HourglassIcon}
                  tone="amber"
                  hint={statHint(metrics!.waitingApproval)}
                />
                <StatCard
                  testId="stat-ready"
                  label={t("dashboard.stats.readyForCollection")}
                  value={metrics!.readyForCollection}
                  icon={PackageCheckIcon}
                  tone="green"
                  hint={statHint(metrics!.readyForCollection)}
                />
              </>
            )}
          </section>

          <div className="grid gap-4 xl:grid-cols-3">
            <ChartCard
              className="xl:col-span-2"
              title={t("dashboard.bookingOverview")}
              description={t("dashboard.bookingOverviewDescription")}
            >
              {data ? (
                <BookingOverviewChart data={bookingsPerDay(data.bookings, 7, now)} />
              ) : (
                <LoadingSkeleton variant="panel" />
              )}
            </ChartCard>
            <ChartCard
              title={t("dashboard.statusDistribution")}
              description={t("dashboard.statusDistributionDescription")}
            >
              {data ? (
                <StatusDistribution data={statusDistribution(data.serviceJobs)} />
              ) : (
                <LoadingSkeleton variant="panel" />
              )}
            </ChartCard>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
            <ChartCard title={t("dashboard.recentActivity")}>
              {data ? (
                <ActivityFeed items={activity} emptyTitle={t("dashboard.recentActivityEmpty")} />
              ) : (
                <LoadingSkeleton variant="panel" />
              )}
            </ChartCard>
            <ChartCard
              title={t("dashboard.upcomingAppointments")}
              action={
                <Button asChild variant="link" size="sm">
                  <Link href="/admin/bookings">{t("dashboard.viewAll")}</Link>
                </Button>
              }
            >
              {!data ? (
                <LoadingSkeleton variant="panel" />
              ) : upcoming.length === 0 ? (
                <EmptyState
                  size="compact"
                  icon={CalendarCheck2Icon}
                  title={t("dashboard.upcomingAppointmentsEmpty")}
                />
              ) : (
                <ul className="divide-y divide-border" data-testid="upcoming-appointments">
                  {upcoming.map((b) => (
                    <li key={b.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                      <div className="flex w-14 shrink-0 flex-col items-center rounded-md bg-muted py-1 text-center">
                        <span className="text-[11px] text-muted-foreground">
                          {formatTime(b.appointmentAt, locale)}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium">{b.customerName}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {b.laptopBrand} · {formatDateTime(b.appointmentAt, locale)}
                        </p>
                      </div>
                      <BookingStatusBadge status={b.status} />
                    </li>
                  ))}
                </ul>
              )}
            </ChartCard>
            <div className="flex flex-col gap-4 lg:col-span-2 xl:col-span-1">
              <ChartCard title={t("dashboard.whatsappStatus")}>
                <ConnectionStatus resource={whatsapp} variant="compact" />
              </ChartCard>
              <ChartCard
                title={t("dashboard.quickActions")}
                description={t("dashboard.quickActionsDescription")}
                contentClassName="grid grid-cols-[minmax(0,1fr)] gap-2"
              >
                {QUICK_ACTIONS.map((a) => (
                  <QuickActionCard
                    key={a.href}
                    href={a.href}
                    icon={a.icon}
                    title={t(a.title)}
                    description={t(a.description)}
                  />
                ))}
              </ChartCard>
            </div>
          </div>
        </>
      )}
    </PageContainer>
  );
}
