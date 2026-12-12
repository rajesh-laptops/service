"use client";

import { isServiceActive } from "@lsc/business-rules";
import type { ServiceStatus } from "@lsc/constants";
import type { AttendanceDoc, DashboardAggregateDoc } from "@lsc/shared-types";
import { where } from "firebase/firestore";
import {
  AlertCircleIcon,
  ArrowUpRightIcon,
  CalendarCheck2Icon,
  ClipboardListIcon,
  LaptopIcon,
  PlusIcon,
  MessageCircleIcon,
  ReceiptIcon,
  RefreshCwIcon,
  StoreIcon,
  UserCheckIcon,
  UserCogIcon,
  UsersIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { PortalPage } from "@/components/app/page";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { formatDate, toBusinessDateKey } from "@/lib/utils/format";

interface QuickCardDef {
  id: string;
  title: string;
  href: string;
  icon: LucideIcon;
  tone: "primary" | "info" | "success" | "warning" | "neutral";
  metric?: { value: number; label: string } | null;
  metricLoading?: boolean;
  visible: boolean;
}

const TONE_ICON: Record<QuickCardDef["tone"], string> = {
  primary: "bg-primary/10 text-primary",
  info: "bg-info-soft text-info",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  neutral: "bg-muted text-foreground/80",
};

function QuickAccessCard({ card }: { card: QuickCardDef }) {
  const Icon = card.icon;
  return (
    <Link
      href={card.href}
      data-testid={`dashboard-card-${card.id}`}
      className="group flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-3.5 transition-colors duration-150 hover:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:gap-6 sm:p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg sm:size-10", TONE_ICON[card.tone])}>
          <Icon className="size-5" aria-hidden />
        </span>
        <ArrowUpRightIcon
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
          aria-hidden
        />
      </div>
      <div className="min-w-0">
        <h2 className="truncate text-sm font-semibold tracking-tight text-foreground group-hover:text-primary sm:text-[15px]">{card.title}</h2>
        {card.metricLoading ? (
          <span className="skeleton-shimmer mt-1 block h-5 w-14 rounded bg-muted" aria-hidden />
        ) : card.metric ? (
          <p className="mt-0.5 flex items-baseline gap-1 tabular-nums" data-testid={`dashboard-metric-${card.id}`}>
            <span className="text-lg font-semibold leading-none text-foreground">{card.metric.value}</span>
            <span className="text-xs text-muted-foreground">{card.metric.label}</span>
          </p>
        ) : null}
      </div>
    </Link>
  );
}

/** Admin home: one card per everyday area, most-used first, each with a live count where useful. */
export function AdminDashboard() {
  const { t, locale } = useI18n();
  const { profile } = useAuth();
  const ready = !!profile;
  const has = (p: string) =>
    profile?.role === "admin" || (profile?.role === "staff" && profile.permissions.includes(p as never));

  const today = toBusinessDateKey(new Date());
  const canSeeSummary = has("dashboard.view") || has("bookings.view") || has("services.viewAll") || has("customers.view");
  const canSeeAttendance = has("attendance.manage");

  const summary = useLiveDoc<DashboardAggregateDoc>(
    ready && canSeeSummary ? "dashboardAggregates/summary" : null,
    [ready, canSeeSummary],
  );
  const todayAttendance = useLiveCollection<AttendanceDoc>(
    ready && canSeeAttendance ? "attendance" : null,
    [where("date", "==", today)],
    [ready, canSeeAttendance, today],
  );

  const s = summary.data;
  const openBookings =
    (s?.bookingsByStatus?.NEW ?? 0) +
    (s?.bookingsByStatus?.CONFIRMED ?? 0) +
    (s?.bookingsByStatus?.RESCHEDULED ?? 0);
  const activeJobs = Object.entries(s?.servicesByStatus ?? {}).reduce(
    (sum, [status, count]) => (isServiceActive(status as ServiceStatus) ? sum + (count ?? 0) : sum),
    0,
  );
  const totalCustomers = s?.totals?.customers ?? 0;
  const checkedInToday = useMemo(
    () => (todayAttendance.data ?? []).filter((r) => Boolean(r.checkInAt) && r.statusOverride !== "absent" && !(r.checkInMethod === "auto" && !r.corrected)).length,
    [todayAttendance.data],
  );

  const summaryLoading = canSeeSummary && summary.status === "loading";
  const attendanceLoading = canSeeAttendance && todayAttendance.status === "loading";
  const loadError =
    summary.status === "error"
      ? summary.error
      : todayAttendance.status === "error"
        ? todayAttendance.error
        : null;

  const canViewInvoices = has("invoices.view");
  const canCreateInvoices = has("invoices.create");

  const allCards: QuickCardDef[] = [
    {
      id: "bookings",
      title: t("nav.items.bookings"),
      href: "/admin/bookings",
      icon: CalendarCheck2Icon,
      tone: "info",
      metric: s ? { value: openBookings, label: t("dashboardCards.open") } : null,
      metricLoading: summaryLoading,
      visible: has("bookings.view"),
    },
    {
      id: "all-repairs",
      title: t("nav.items.allRepairs"),
      href: "/admin/services",
      icon: ClipboardListIcon,
      tone: "warning",
      metric: s ? { value: activeJobs, label: t("dashboardCards.active") } : null,
      metricLoading: summaryLoading,
      visible: has("services.viewAll"),
    },
    {
      id: "repair-laptop",
      title: t("nav.items.repairLaptop"),
      href: "/admin/services/new",
      icon: WrenchIcon,
      tone: "primary",
      visible: has("services.create"),
    },
    {
      id: "invoices",
      title: t("nav.items.invoices"),
      href: canViewInvoices ? "/admin/invoices" : "/admin/invoices/new",
      icon: ReceiptIcon,
      tone: "success",
      visible: canViewInvoices || canCreateInvoices,
    },
    {
      id: "refurbished",
      title: t("nav.items.refurbished"),
      href: "/admin/refurbished",
      icon: LaptopIcon,
      tone: "info",
      visible: has("inventory.view") || has("sales.view"),
    },
    {
      id: "whatsapp",
      title: t("nav.items.whatsapp"),
      href: "/admin/whatsapp",
      icon: MessageCircleIcon,
      tone: "success",
      visible: has("whatsapp.view"),
    },
    {
      id: "customers",
      title: t("nav.items.customers"),
      href: "/admin/customers",
      icon: UsersIcon,
      tone: "neutral",
      metric: s ? { value: totalCustomers, label: t("dashboardCards.total") } : null,
      metricLoading: summaryLoading,
      visible: has("customers.view"),
    },
    {
      id: "staff",
      title: t("nav.items.staff"),
      href: "/admin/staff",
      icon: UserCogIcon,
      tone: "primary",
      metric: s ? { value: s.totals?.staff ?? 0, label: t("dashboardCards.total") } : null,
      metricLoading: summaryLoading,
      visible: has("staff.view"),
    },
    {
      id: "dealers",
      title: t("nav.items.dealers"),
      href: "/admin/dealers",
      icon: StoreIcon,
      tone: "warning",
      metric: s ? { value: s.totals?.dealers ?? 0, label: t("dashboardCards.total") } : null,
      metricLoading: summaryLoading,
      visible: has("dealers.view"),
    },
    {
      id: "attendance",
      title: t("nav.items.attendance"),
      href: "/admin/attendance",
      icon: UserCheckIcon,
      tone: "info",
      metric: todayAttendance.status === "success" ? { value: checkedInToday, label: t("dashboardCards.today") } : null,
      metricLoading: attendanceLoading,
      visible: canSeeAttendance,
    },
  ];
  // Most-used first: start a repair, then the work lists, money, people, and the rest.
  const ORDER = ["repair-laptop", "all-repairs", "bookings", "invoices", "refurbished", "staff", "dealers", "attendance", "customers", "whatsapp"];
  const cards = allCards.filter((c) => c.visible).sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));

  const greetingName = profile?.displayName?.split(" ")[0] ?? "";

  return (
    <PortalPage
      title={
        <span data-testid="dashboard-greeting">
          {greetingName ? t("dashboardCards.welcome", { name: greetingName }) : t("nav.items.dashboard")}
        </span>
      }
      description={formatDate(new Date(), locale, {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      })}
    >
      {loadError ? (
        <div
          className="flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning-soft/40 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
          role="alert"
        >
          <div className="flex items-center gap-2 text-foreground">
            <AlertCircleIcon className="size-4 shrink-0 text-warning" />
            <span>Some numbers could not be loaded right now. All the cards below still open normally.</span>
          </div>
          <Button variant="outline" size="sm" className="w-full sm:w-auto" onClick={() => window.location.reload()}>
            <RefreshCwIcon /> Retry
          </Button>
        </div>
      ) : null}

      {!ready ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="skeleton-shimmer h-28 sm:h-36 rounded-xl border border-border bg-muted/60" />
          ))}
        </div>
      ) : cards.length === 0 ? (
        <EmptyState
          icon={ClipboardListIcon}
          title="No dashboard modules enabled"
          description="Ask an administrator to grant access to the modules you need."
        />
      ) : (
        <section
          aria-label="Quick access"
          data-testid="admin-dashboard-cards"
          className="grid grid-cols-2 gap-3 pb-20 sm:gap-4 lg:grid-cols-3 lg:pb-0 xl:grid-cols-4"
        >
          {cards.map((card) => (
            <QuickAccessCard key={card.id} card={card} />
          ))}
        </section>
      )}
      {ready && has("services.create") ? <AddRepairFab label={t("nav.items.repairLaptop")} /> : null}
    </PortalPage>
  );
}

const noopSubscribe = () => () => undefined;

/**
 * Floating "+ Add Repair" button. Rendered into <body> so page animations (CSS transforms) can't
 * move it; sits above the phone tab bar and in the bottom-right corner on desktop.
 */
function AddRepairFab({ label }: { label: string }) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!mounted) return null;
  return createPortal(
        <Link
          href="/admin/services/new"
          data-testid="fab-add-repair"
          aria-label={label}
          className="fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 inline-flex h-14 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-transform duration-150 hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 lg:right-8 lg:bottom-8"
        >
          <PlusIcon className="size-5" aria-hidden /> Add Repair
        </Link>,
    document.body,
  );
}
