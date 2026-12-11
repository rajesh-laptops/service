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
  MessageCircleIcon,
  ReceiptIcon,
  RefreshCwIcon,
  UserCheckIcon,
  UsersIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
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
  description: string;
  href: string;
  icon: LucideIcon;
  tone: "primary" | "info" | "success" | "warning" | "neutral";
  metric?: { value: number; label: string } | null;
  metricLoading?: boolean;
  featured?: boolean;
  visible: boolean;
}

const TONE_ICON: Record<QuickCardDef["tone"], string> = {
  primary: "bg-primary/12 text-primary",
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
      className={cn(
        "group relative flex flex-col justify-between gap-5 rounded-2xl border p-5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
        card.featured
          ? "border-primary/35 bg-gradient-to-br from-primary-soft/55 via-card to-card hover:border-primary/60 hover:shadow-md"
          : "border-border/80 bg-card hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-md",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105", TONE_ICON[card.tone])}>
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="flex items-center gap-2">
          {card.metricLoading ? (
            <span className="skeleton-shimmer h-6 w-14 rounded-lg bg-muted" aria-hidden />
          ) : card.metric ? (
            <span
              className="inline-flex items-baseline gap-1 rounded-lg bg-muted/70 px-2.5 py-1 text-xs font-medium text-foreground tabular-nums"
              data-testid={`dashboard-metric-${card.id}`}
            >
              <span className="text-sm font-bold">{card.metric.value}</span>
              <span className="text-[11px] text-muted-foreground">{card.metric.label}</span>
            </span>
          ) : null}
          <ArrowUpRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" aria-hidden />
        </div>
      </div>

      <div className="space-y-1">
        <h2 className="text-base font-semibold tracking-tight text-foreground group-hover:text-primary">{card.title}</h2>
        <p className="text-xs leading-relaxed text-muted-foreground">{card.description}</p>
      </div>
    </Link>
  );
}

/**
 * Simplified Admin Dashboard: fast, clean quick-access hub displaying ONLY the 7 core modules
 * (Bookings, All Repairs, Repair a Laptop, Invoices, WhatsApp, Customers, Attendance).
 */
export function AdminDashboard() {
  const { t, locale } = useI18n();
  const { profile } = useAuth();
  const ready = !!profile;
  const has = (p: string) => profile?.role === "admin" || (profile?.role === "staff" && profile.permissions.includes(p as never));

  const today = useMemo(() => toBusinessDateKey(new Date()), []);
  const canSeeSummary = has("dashboard.view") || has("bookings.view") || has("services.viewAll") || has("customers.view");
  const canSeeAttendance = has("attendance.manage");

  const summary = useLiveDoc<DashboardAggregateDoc>(ready && canSeeSummary ? "dashboardAggregates/summary" : null, [ready, canSeeSummary]);
  const todayAttendance = useLiveCollection<AttendanceDoc>(
    ready && canSeeAttendance ? "attendance" : null,
    [where("date", "==", today)],
    [ready, canSeeAttendance, today],
  );

  const s = summary.data;
  const openBookings = (s?.bookingsByStatus?.NEW ?? 0) + (s?.bookingsByStatus?.CONFIRMED ?? 0) + (s?.bookingsByStatus?.RESCHEDULED ?? 0);
  const activeJobs = Object.entries(s?.servicesByStatus ?? {}).reduce(
    (sum, [status, count]) => (isServiceActive(status as ServiceStatus) ? sum + (count ?? 0) : sum),
    0,
  );
  const totalCustomers = s?.totals?.customers ?? 0;
  const checkedInToday = useMemo(
    () => (todayAttendance.data ?? []).filter((r) => Boolean(r.checkInAt)).length,
    [todayAttendance.data],
  );

  const summaryLoading = canSeeSummary && summary.status === "loading";
  const attendanceLoading = canSeeAttendance && todayAttendance.status === "loading";
  const loadError = summary.status === "error" ? summary.error : todayAttendance.status === "error" ? todayAttendance.error : null;

  const canViewInvoices = has("invoices.view");
  const canCreateInvoices = has("invoices.create");

  const allCards: QuickCardDef[] = [
    {
      id: "bookings",
      title: "Bookings",
      description: "Review, confirm, reschedule, or convert customer appointments.",
      href: "/admin/bookings",
      icon: CalendarCheck2Icon,
      tone: "info",
      metric: s ? { value: openBookings, label: "open" } : null,
      metricLoading: summaryLoading,
      visible: has("bookings.view"),
    },
    {
      id: "all-repairs",
      title: "All Repairs",
      description: "Track active jobs, update repair status, and manage deliveries.",
      href: "/admin/services",
      icon: ClipboardListIcon,
      tone: "warning",
      metric: s ? { value: activeJobs, label: "active" } : null,
      metricLoading: summaryLoading,
      visible: has("services.viewAll"),
    },
    {
      id: "repair-laptop",
      title: "Repair a Laptop",
      description: "Register a walk-in laptop repair directly — no invoice required.",
      href: "/admin/services/new",
      icon: WrenchIcon,
      tone: "primary",
      featured: true,
      visible: has("services.create"),
    },
    {
      id: "invoices",
      title: "Invoices",
      description: "Create optional invoices, edit, preview, download PDF, or share.",
      href: canViewInvoices ? "/admin/invoices" : "/admin/invoices/new",
      icon: ReceiptIcon,
      tone: "success",
      visible: canViewInvoices || canCreateInvoices,
    },
    {
      id: "whatsapp",
      title: "WhatsApp",
      description: "Manage customer message templates and Click-to-Chat updates.",
      href: "/admin/whatsapp",
      icon: MessageCircleIcon,
      tone: "success",
      visible: has("whatsapp.view"),
    },
    {
      id: "customers",
      title: "Customers",
      description: "Browse customer profiles, contact details, and repair history.",
      href: "/admin/customers",
      icon: UsersIcon,
      tone: "neutral",
      metric: s ? { value: totalCustomers, label: "total" } : null,
      metricLoading: summaryLoading,
      visible: has("customers.view"),
    },
    {
      id: "attendance",
      title: "Attendance",
      description: "Monitor daily check-ins, working hours, and staff reports.",
      href: "/admin/attendance",
      icon: UserCheckIcon,
      tone: "info",
      metric: todayAttendance.status === "success" ? { value: checkedInToday, label: "today" } : null,
      metricLoading: attendanceLoading,
      visible: canSeeAttendance,
    },
  ];
  const cards = allCards.filter((c) => c.visible);

  const greetingName = profile?.displayName?.split(" ")[0] ?? "";

  return (
    <PortalPage
      title={
        <span data-testid="dashboard-greeting">
          {greetingName ? `Welcome back, ${greetingName}` : t("nav.items.dashboard")}
        </span>
      }
      description={formatDate(new Date(), locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
      actions={
        canCreateInvoices ? (
          <Button asChild variant="outline" data-testid="dashboard-invoice">
            <Link href="/admin/invoices/new"><ReceiptIcon /> Create Invoice</Link>
          </Button>
        ) : null
      }
    >
      {loadError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning-soft/40 px-4 py-3 text-sm" role="alert">
          <div className="flex items-center gap-2 text-foreground">
            <AlertCircleIcon className="size-4 shrink-0 text-warning" />
            <span>Live counts could not be loaded ({loadError.message}). Quick access links below still work normally.</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
            <RefreshCwIcon /> Retry
          </Button>
        </div>
      ) : null}

      {!ready ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="skeleton-shimmer h-36 rounded-2xl border border-border/60 bg-muted/60" />
          ))}
        </div>
      ) : cards.length === 0 ? (
        <EmptyState
          icon={ClipboardListIcon}
          title="No dashboard modules enabled"
          description="Ask an administrator to grant access to the modules you need."
        />
      ) : (
        <section aria-label="Quick access" data-testid="admin-dashboard-cards" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {cards.map((card) => (
            <QuickAccessCard key={card.id} card={card} />
          ))}
        </section>
      )}
    </PortalPage>
  );
}
