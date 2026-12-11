"use client";

import { formatClock12, type AttendancePolicy } from "@lsc/business-rules";
import { SUPPORTED_LOCALES, type ServiceStatus } from "@lsc/constants";
import { problemSummary } from "@lsc/constants";
import type { AttendanceDoc, InAppNotificationDoc, LeaveRequestDoc, ServiceJobDoc, StaffProfile } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy, where } from "firebase/firestore";
import {
  AlertTriangleIcon,
  ReceiptIcon,
  CameraIcon,
  CheckCircle2Icon,
  ClockIcon,
  ScanFaceIcon,
  ArrowRightIcon,
  ChevronRightIcon,
  HistoryIcon,
  UserCircleIcon,
  BellIcon,
  CalendarIcon,
  ClipboardListIcon,
  IdCardIcon,
  Loader2Icon,
  LogOutIcon,
  PackageIcon,
  PlusIcon,
  UserCheckIcon,
  WrenchIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { PortalPage } from "@/components/app/page";
import { SchemaForm } from "@/components/app/schema-form";
import { DetailList } from "@/components/dialogs/detail-drawer";
import { EmptyState } from "@/components/feedback/empty-state";
import { LanguageSwitcher } from "@/components/navigation/language-switcher";
import { ThemeSwitcher } from "@/components/navigation/theme-switcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/auth-provider";
import { ServicesTable } from "@/features/admin/operations";
import { useCommand } from "@/hooks/use-command";
import { Switch } from "@/components/ui/switch";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { AttendanceCheckInDialog } from "@/features/staff/attendance-camera";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import {
  formatDate,
  formatDateTime,
  formatDurationMinutes,
  formatIstTime,
  formatPhone,
  greetingKeyFor,
  hourInBusinessTimezone,
  istMinuteOfDay,
  toBusinessDateKey,
} from "@/lib/utils/format";
import { AttendanceReports, useAttendancePolicy } from "@/features/attendance/attendance-reports";

export const STAFF_QUEUES = {
  diagnosis: ["ASSIGNED_TO_TECHNICIAN", "DIAGNOSIS_PENDING", "DIAGNOSIS_IN_PROGRESS"],
  estimates: ["DIAGNOSIS_COMPLETED", "ESTIMATE_PREPARED", "AWAITING_CUSTOMER_APPROVAL", "REJECTED"],
  repair: ["APPROVED", "REPAIR_PENDING", "REPAIR_IN_PROGRESS", "PARTS_RECEIVED", "TESTING_FAILED"],
  testing: ["REPAIR_COMPLETED", "QUALITY_TESTING", "TESTING_PASSED"],
  parts: ["PARTS_REQUIRED", "PARTS_ORDERED", "PARTS_RECEIVED"],
  history: ["DELIVERED", "WARRANTY_ACTIVE", "CLOSED", "CANCELLED"],
  /** "Repair a Laptop": every job assigned to me that still needs work at the bench. */
  active: [
    "ASSIGNED_TO_TECHNICIAN", "DIAGNOSIS_PENDING", "DIAGNOSIS_IN_PROGRESS", "DIAGNOSIS_COMPLETED", "ESTIMATE_PREPARED",
    "AWAITING_CUSTOMER_APPROVAL", "APPROVED", "REPAIR_PENDING", "REPAIR_IN_PROGRESS", "PARTS_REQUIRED", "PARTS_ORDERED",
    "PARTS_RECEIVED", "REPAIR_COMPLETED", "QUALITY_TESTING", "TESTING_FAILED", "TESTING_PASSED",
  ],
} satisfies Record<string, ServiceStatus[]>;

const TERMINAL_STATUSES: readonly ServiceStatus[] = ["DELIVERED", "WARRANTY_ACTIVE", "CLOSED", "CANCELLED"];

function useMyJobs() {
  const { profile } = useAuth();
  return useLiveCollection<ServiceJobDoc>(
    profile ? "serviceJobs" : null,
    [where("assignedTechnicianId", "==", profile?.uid ?? "-"), orderBy("updatedAt", "desc")],
    [profile?.uid],
  );
}

function useMinuteClock(): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return nowMs;
}

function isOverdueJob(job: ServiceJobDoc, nowMs: number): boolean {
  if (TERMINAL_STATUSES.includes(job.status)) return false;
  const etaMs = job.estimatedDeliveryAt?.toMillis?.() ?? 0;
  return etaMs > 0 && etaMs < nowMs;
}

function AttendanceCard({ policy: externalPolicy }: { policy?: AttendancePolicy } = {}) {
  const { t } = useI18n();
  const { profile } = useAuth();
  const livePolicy = useAttendancePolicy(!externalPolicy);
  const policy = externalPolicy ?? livePolicy.policy;
  const nowMs = useMinuteClock();
  const today = toBusinessDateKey(new Date(nowMs));
  const currentMin = istMinuteOfDay(new Date(nowMs)) ?? 0;
  const rec = useLiveDoc<AttendanceDoc>(profile ? `attendance/${profile.uid}_${today}` : null, [profile?.uid, today]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const a = rec.data;

  // Never offer Check in / Check out until today's record has actually loaded: offering it on a failed
  // or pending read lets staff press it twice and hit "already checked in".
  if (rec.status !== "success") {
    return (
      <Card className="rounded-2xl">
        <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base"><ScanFaceIcon className="size-5 text-primary" aria-hidden="true" /> {t("attendance.today")}</CardTitle></CardHeader>
        <CardContent>
          {rec.status === "loading"
            ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2Icon className="size-4 animate-spin" /> {t("common.loading")}</p>
            : <p role="alert" className="text-sm text-destructive">{t("attendance.loadFailed")}</p>}
        </CardContent>
      </Card>
    );
  }

  const workingHoursLabel = `${formatClock12(policy.shiftStartMin)} – ${formatClock12(policy.shiftEndMin)}`;
  const isMarkedAbsent = a?.statusOverride === "absent";
  const isClockedIn = Boolean(!isMarkedAbsent && a?.checkInAt && !a.checkOutAt);
  const workedMin = isMarkedAbsent
    ? 0
    : a?.checkOutAt
      ? a.workedMinutes ?? 0
      : a?.checkInAt
        ? Math.max(0, Math.round((nowMs - a.checkInAt.toMillis()) / 60_000))
        : 0;
  const isHalfDay =
    !isMarkedAbsent &&
    (a?.statusOverride === "half_day" || (Boolean(a?.checkOutAt) && a?.statusOverride !== "present" && workedMin < policy.halfDayBelowMinutes));
  const canCheckIn = !isMarkedAbsent && (!a?.checkInAt || (a.checkInMethod === "auto" && !a.checkOutAt));
  const afterHours = currentMin >= policy.shiftEndMin;

  return (
    <Card data-testid="attendance-card" className="rounded-2xl">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <span className="flex size-8 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <ScanFaceIcon className="size-4" aria-hidden="true" />
          </span>
          {t("attendance.today")}
        </CardTitle>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
          {isMarkedAbsent ? (
            <span className="font-semibold text-destructive">Marked Absent</span>
          ) : a?.checkInAt ? (
            <span className={isHalfDay ? "font-semibold text-warning" : isClockedIn ? "font-semibold text-info" : "font-semibold text-success"}>
              {formatDurationMinutes(workedMin)}
              {isHalfDay ? " · Half Day" : ""}
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1">
            <ClockIcon className="size-3" aria-hidden="true" /> {workingHoursLabel}
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {isMarkedAbsent ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
            <p className="font-semibold">Today&apos;s attendance was marked absent by an administrator.</p>
            {a?.correctionReason ? <p className="mt-0.5 opacity-90">Reason: {a.correctionReason}</p> : null}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2.5 text-sm">
              <div className="rounded-xl border border-border/60 bg-muted/50 px-3 py-2.5">
                <p className="text-xs font-medium text-muted-foreground">{t("attendance.checkIn")}</p>
                <p className="mt-0.5 text-base font-bold tabular-nums">{formatIstTime(a?.checkInAt)}</p>
                {a?.late ? <span className="mt-0.5 block text-xs font-medium text-warning">{t("attendance.late")}</span> : null}
              </div>
              <div className="rounded-xl border border-border/60 bg-muted/50 px-3 py-2.5">
                <p className="text-xs font-medium text-muted-foreground">{t("attendance.checkOut")}</p>
                <p className="mt-0.5 text-base font-bold tabular-nums">{formatIstTime(a?.checkOutAt)}</p>
                {a?.checkOutMethod === "auto" ? <span className="mt-0.5 block text-xs text-muted-foreground">{t("attendance.autoCheckout")}</span> : null}
              </div>
            </div>
            {a?.checkInMethod === "auto" && !a.checkOutAt ? (
              <p className="rounded-xl bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground">{t("attendance.autoCheckinStaff")}</p>
            ) : null}
            {a?.checkInAt ? (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {a.verification === "photo_blink" ? <CheckCircle2Icon className="size-3.5 shrink-0 text-success" aria-hidden="true" /> : <AlertTriangleIcon className="size-3.5 shrink-0 text-warning" aria-hidden="true" />}
                <span>{t(`attendance.verification.${a.verification ?? "none"}` as never)}</span>
              </p>
            ) : null}
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {canCheckIn ? (
                <Button
                  className="w-full sm:w-auto"
                  onClick={() => setCameraOpen(true)}
                  disabled={afterHours}
                  data-testid="check-in"
                >
                  <CameraIcon /> {t("attendance.checkInNow")}
                </Button>
              ) : null}
              {isClockedIn ? (
                <CommandButton
                  command="checkOut"
                  input={{}}
                  label={<><LogOutIcon /> {t("attendance.checkOutNow")}</>}
                  success={t("attendance.checkedOut")}
                  testId="check-out"
                />
              ) : null}
            </div>
          </>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">
          {afterHours && canCheckIn ? `${workingHoursLabel} — ${t("attendance.autoCheckoutNote")}` : t("attendance.autoCheckoutNote")}
        </p>
        <AttendanceCheckInDialog open={cameraOpen} onOpenChange={setCameraOpen} />
      </CardContent>
    </Card>
  );
}

export function StaffDashboard() {
  const { t, locale } = useI18n();
  const { profile } = useAuth();
  const jobs = useMyJobs();
  const isStaffRole = profile?.role === "staff";
  const staffProfile = useLiveDoc<StaffProfile>(
    isStaffRole && profile ? `staffProfiles/${profile.uid}` : null,
    [profile?.uid, isStaffRole],
  );
  const notifications = useLiveCollection<InAppNotificationDoc>(
    profile ? "notifications" : null,
    [where("recipientUid", "==", profile?.uid ?? "-"), orderBy("createdAt", "desc")],
    [profile?.uid],
    15,
  );

  const nowMs = useMinuteClock();
  const mine = jobs.data ?? [];
  const todayKey = toBusinessDateKey(new Date(nowMs));
  const activeCount = mine.filter((j) => !TERMINAL_STATUSES.includes(j.status)).length;
  const fresh = mine.filter((j) => j.status === "ASSIGNED_TO_TECHNICIAN");
  const overdue = mine.filter((j) => isOverdueJob(j, nowMs));
  const unreadCount = (notifications.data ?? []).filter((item) => !item.read).length;
  const canCreateService = profile?.role === "admin" || Boolean(profile?.permissions?.includes("services.create"));
  const canInvoice = profile?.role === "admin" || Boolean(profile?.permissions?.includes("invoices.create"));
  const sp = staffProfile.data;

  const firstName = (profile?.displayName ?? "").split(" ")[0] ?? "";
  const greeting = t(greetingKeyFor(hourInBusinessTimezone(new Date(nowMs))));
  const historyCount = mine.filter((j) => TERMINAL_STATUSES.includes(j.status)).length;

  const quick = [
    { href: "/staff/my-jobs", label: t("nav.items.myJobs"), icon: ClipboardListIcon, tone: "bg-primary-soft text-primary", value: activeCount, testId: "staff-assigned" },
    { href: "/staff/history", label: t("nav.items.myHistory"), icon: HistoryIcon, tone: "bg-success-soft text-success", value: historyCount, testId: undefined },
    { href: "/staff/attendance", label: t("nav.items.attendance"), icon: UserCheckIcon, tone: "bg-purple-soft text-purple", value: null, testId: undefined },
    { href: "/staff/profile", label: t("nav.items.profile"), icon: UserCircleIcon, tone: "bg-primary-soft text-primary", value: null, testId: undefined },
  ];

  return (
    <PortalPage
      title={t("dashboard.greetingLine", { greeting, name: firstName })}
      description={t("staffPortal.todayLine")}
      actions={canCreateService || canInvoice ? (
        <>
          {canInvoice ? <Button asChild variant="outline" data-testid="staff-invoice"><Link href="/staff/invoices/new"><ReceiptIcon /> Invoice</Link></Button> : null}
          {canCreateService ? <Button asChild data-testid="walk-in"><Link href="/staff/repair/new"><PlusIcon /> {t("register.button")}</Link></Button> : null}
        </>
      ) : null}
    >
      {/* Mobile-first staff context strip */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge tone="outline" className="gap-1.5 rounded-xl px-2.5 py-1">
          <CalendarIcon className="size-3.5" aria-hidden="true" />
          {t("staffPortal.todayDate", { date: formatDate(`${todayKey}T12:00:00+05:30`, locale) })}
        </Badge>
        {sp?.designation ? <Badge tone="neutral" className="rounded-xl px-2.5 py-1">{t(`designations.${sp.designation}` as TranslationKey)}</Badge> : null}
        {sp?.employeeId ? (
          <Badge tone="outline" className="gap-1 rounded-xl px-2.5 py-1 font-mono">
            <IdCardIcon className="size-3.5" aria-hidden="true" />
            {t("staffPortal.employeeCode", { id: sp.employeeId })}
          </Badge>
        ) : null}
      </div>

      {/* Primary mobile hero action card */}
      <Link
        href="/staff/repair"
        data-testid="staff-repair-laptop"
        className="press-effect group relative flex items-center justify-between gap-3.5 overflow-hidden rounded-2xl bg-primary bg-[linear-gradient(120deg,#0875e1_0%,#0756bd_100%)] p-4 text-primary-foreground shadow-[0_14px_30px_-14px_rgb(8_117_225/0.7)] transition-shadow duration-200 hover:shadow-[0_18px_36px_-14px_rgb(8_117_225/0.8)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none sm:px-6 sm:py-5 dark:bg-none"
      >
        <span className="flex min-w-0 items-center gap-3.5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white/15">
            <WrenchIcon className="size-6" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-base font-bold tracking-wide uppercase sm:text-xl">{t("nav.items.repairLaptop")}</span>
            <span className="mt-0.5 block text-xs text-white/85 sm:text-sm">{t("staffPortal.openJobs", { count: activeCount })}</span>
          </span>
        </span>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
          <ArrowRightIcon className="size-5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </Link>

      {/* Mobile card row: Availability + Register Laptop */}
      <div className="grid gap-3 md:grid-cols-2">
        <AvailabilityToggle availability={staffProfile.data?.availability} loading={isStaffRole && staffProfile.status === "loading"} />
        <Link
          href="/staff/repair/new"
          data-testid="staff-register-laptop"
          className="press-effect liquid-card card-interactive flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className="flex min-w-0 items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success-soft-foreground">
              <PlusIcon className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-navy sm:text-base dark:text-foreground">{t("register.button")}</span>
              <span className="block truncate text-xs text-muted-foreground">{t("register.description")}</span>
            </span>
          </span>
          <ChevronRightIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
      </div>

      {/* Mobile 2x2 quick-action metric cards */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={t("staffPortal.quickActions")}>
        {quick.map((q) => (
          <Link
            key={q.href}
            href={q.href}
            data-testid={q.testId}
            className="liquid-card card-interactive press-effect flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-4 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${q.tone}`}>
                <q.icon className="size-5" aria-hidden="true" />
              </span>
              {q.value !== null ? (
                <span className="text-2xl font-bold tracking-tight tabular-nums text-navy dark:text-foreground">{q.value}</span>
              ) : (
                <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              )}
            </div>
            <span className="text-sm font-semibold leading-snug text-navy dark:text-foreground">{q.label}</span>
          </Link>
        ))}
      </section>

      {/* Mobile stack: Attendance card + New Assignments cards */}
      <div className="grid gap-4 lg:grid-cols-3">
        <AttendanceCard />
        <Card className="rounded-2xl lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardListIcon className="size-4 text-primary" aria-hidden="true" />
              {t("staffPortal.newAssignments")}
              {fresh.length > 0 ? <Badge tone="info">{fresh.length}</Badge> : null}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {fresh.length === 0 ? (
              <EmptyState size="compact" icon={ClipboardListIcon} title={t("staffPortal.noNew")} />
            ) : (
              <ul className="space-y-2.5">
                {fresh.map((j) => {
                  const summary = problemSummary(j.problems, j.problemDescription);
                  return (
                    <li key={j.id}>
                      <Link
                        href={`/staff/job-details/${j.id}`}
                        className="press-effect block rounded-xl border border-border/75 bg-muted/35 p-3.5 transition-colors hover:bg-muted/65 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-md bg-primary-soft px-2 py-0.5 font-mono text-xs font-semibold text-primary">
                            {j.repairId ?? j.code}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {j.updatedAt ? formatDate(j.updatedAt.toDate(), locale) : ""}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-foreground">{j.laptop.brand} {j.laptop.model}</p>
                            {summary ? <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{summary}</p> : null}
                          </div>
                          <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Mobile card lists: Urgent & Overdue + Notifications */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="rounded-2xl">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangleIcon className="size-4 text-destructive" aria-hidden="true" />
              {t("staffPortal.urgentTasks")}
              {overdue.length > 0 ? <Badge tone="danger">{overdue.length}</Badge> : null}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {overdue.length === 0 ? (
              <EmptyState size="compact" icon={AlertTriangleIcon} title={t("staffPortal.noUrgent")} />
            ) : (
              <ul className="space-y-2.5">
                {overdue.slice(0, 8).map((j) => (
                  <li key={j.id}>
                    <Link
                      href={`/staff/job-details/${j.id}`}
                      className="press-effect block rounded-xl border border-destructive/25 bg-destructive/5 p-3.5 transition-colors hover:bg-destructive/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-primary">{j.repairId ?? j.code}</span>
                        <Badge tone="danger" className="tabular-nums">
                          {j.estimatedDeliveryAt ? formatDate(j.estimatedDeliveryAt.toDate(), locale) : ""}
                        </Badge>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                          {j.customerName} · {j.laptop.brand} {j.laptop.model}
                        </p>
                        <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <BellIcon className="size-4 text-primary" aria-hidden="true" />
              {t("staffPortal.notifications")}
              {unreadCount > 0 ? <Badge tone="warning">{unreadCount}</Badge> : null}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {(notifications.data ?? []).length === 0 ? (
              <EmptyState size="compact" icon={BellIcon} title={t("staffPortal.noNotifications")} />
            ) : (
              <ul className="space-y-2.5">
                {(notifications.data ?? []).slice(0, 8).map((item) => (
                  <li
                    key={item.id}
                    className={`rounded-xl border p-3.5 text-sm ${item.read ? "border-border/70 bg-muted/25" : "border-primary/25 bg-primary-soft/20"}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className={item.read ? "text-muted-foreground" : "font-semibold text-foreground"}>
                          {item.link ? <Link href={item.link} className="hover:underline">{item.title}</Link> : item.title}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{item.body}</p>
                        {item.createdAt ? (
                          <p className="mt-1.5 text-[11px] text-muted-foreground tabular-nums">
                            {formatDateTime(item.createdAt.toDate(), locale)}
                          </p>
                        ) : null}
                      </div>
                      {!item.read ? (
                        <CommandButton
                          command="markNotificationRead"
                          input={{ notificationId: item.id }}
                          label={t("staffPortal.markRead")}
                          variant="outline"
                          success={t("common.saved")}
                        />
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </PortalPage>
  );
}

export function StaffJobs({ queue, all = false }: { queue?: keyof typeof STAFF_QUEUES; all?: boolean }) {
  const { t } = useI18n();
  const { profile } = useAuth();
  const titles = {
    diagnosis: "nav.items.diagnosis",
    estimates: "nav.items.estimates",
    repair: "nav.items.repairUpdates",
    testing: "nav.items.testing",
    parts: "nav.items.parts",
    history: "nav.items.myHistory",
    active: "nav.items.repairLaptop",
  } as const;
  const canCreateService = profile?.role === "admin" || Boolean(profile?.permissions?.includes("services.create"));
  const canInvoice = profile?.role === "admin" || Boolean(profile?.permissions?.includes("invoices.create"));
  return (
    <ServicesTable
      // Work queues show every repair in that stage (anyone can pick it up); "My jobs" shows mine.
      constraints={queue || all ? [orderBy("updatedAt", "desc")] : [where("assignedTechnicianId", "==", profile?.uid ?? "-"), orderBy("updatedAt", "desc")]}
      deps={[profile?.uid, queue, all]}
      basePath="/staff/job-details"
      title={all ? t("nav.items.allRepairs") : queue ? t(titles[queue]) : t("nav.items.myJobs")}
      description={all ? t("staffPortal.allRepairsHint") : queue === "history" ? t("staffPortal.historyHint") : queue ? t(`staffPortal.queues.${queue}`) : t("staffPortal.myJobsHint")}
      statuses={queue ? STAFF_QUEUES[queue] : undefined}
      actions={
        queue === "active" && (canCreateService || canInvoice) ? (
          <div className="flex flex-wrap items-center gap-2">
            {canInvoice ? (
              <Button asChild variant="outline" data-testid="staff-jobs-invoice">
                <Link href="/staff/invoices/new"><ReceiptIcon /> Invoice</Link>
              </Button>
            ) : null}
            {canCreateService ? (
              <Button asChild><Link href="/staff/repair/new"><PlusIcon /> {t("register.button")}</Link></Button>
            ) : null}
          </div>
        ) : queue === "parts" ? (
          <Link className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline" href="/staff/my-jobs"><PackageIcon className="size-4" />{t("nav.items.myJobs")}</Link>
        ) : null
      }
    />
  );
}

export function StaffAttendance() {
  const { t, locale } = useI18n();
  const { profile } = useAuth();
  const nowMs = useMinuteClock();
  const todayKey = toBusinessDateKey(new Date(nowMs));
  const sharedPolicy = useAttendancePolicy(Boolean(profile));
  const history = useLiveCollection<AttendanceDoc>(
    profile ? "attendance" : null,
    [where("staffId", "==", profile?.uid ?? "-"), orderBy("date", "desc")],
    [profile?.uid],
    400,
  );
  const leaves = useLiveCollection<LeaveRequestDoc>(
    profile ? "leaveRequests" : null,
    [where("staffId", "==", profile?.uid ?? "-"), orderBy("createdAt", "desc")],
    [profile?.uid],
    100,
  );

  const workedFor = (a: AttendanceDoc) => {
    if (a.checkOutAt) return a.workedMinutes ?? 0;
    if (a.checkInAt && a.date === todayKey) return Math.max(0, Math.round((nowMs - a.checkInAt.toMillis()) / 60_000));
    return a.workedMinutes ?? 0;
  };

  return (
    <PortalPage
      title={t("nav.items.attendance")}
      description={t("staffPortal.attendanceHint")}
      actions={
        <ActionDialog
          command="requestLeave"
          title={t("attendance.requestLeave")}
          triggerLabel={t("attendance.requestLeave")}
          triggerVariant="outline"
          schema={S.leaveRequestSchema}
          success={t("attendance.leaveRequested")}
          fields={[
            { name: "from", label: t("common.from"), type: "date", required: true },
            { name: "to", label: t("common.to"), type: "date", required: true },
            { name: "reason", label: t("common.reason"), type: "text", required: true },
          ]}
        />
      }
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <AttendanceCard policy={sharedPolicy.policy} />
      </div>
      {profile ? (
        <AttendanceReports
          scope="self"
          selfId={profile.uid}
          selfName={profile.displayName}
          externalRecords={history.data ?? []}
          externalRecordsLoading={history.status === "loading"}
          externalRecordsError={history.status === "error" ? history.error : undefined}
          externalLeaves={leaves.data ?? []}
          externalPolicy={sharedPolicy.policy}
          externalPolicyLoading={sharedPolicy.loading}
        />
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="rounded-2xl">
          <CardHeader><CardTitle>{t("attendance.history")}</CardTitle></CardHeader>
          <CardContent>
            {history.status === "error" ? (
              <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">{t("attendance.loadFailed")}</p>
            ) : history.status === "loading" ? (
              <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground"><Loader2Icon className="size-4 animate-spin" /> {t("common.loading")}</div>
            ) : (history.data ?? []).length === 0 ? (
              <EmptyState size="compact" icon={UserCheckIcon} title={t("attendance.none")} />
            ) : (
              <ul className="space-y-2">
                {(history.data ?? []).slice(0, 62).map((a) => {
                  const worked = a.statusOverride === "absent" ? 0 : workedFor(a);
                  const half =
                    a.statusOverride !== "absent" &&
                    (a.statusOverride === "half_day" || (Boolean(a.checkOutAt) && a.statusOverride !== "present" && worked < sharedPolicy.policy.halfDayBelowMinutes));
                  return (
                    <li key={a.id} className="rounded-xl border border-border/75 bg-muted/30 p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{formatDate(`${a.date}T12:00:00+05:30`, locale)}</span>
                        <span className="flex flex-wrap items-center gap-x-2 text-xs">
                          {a.statusOverride === "absent" ? (
                            <span className="font-semibold text-destructive">Absent</span>
                          ) : half ? (
                            <span className="font-semibold text-warning">Half Day</span>
                          ) : (
                            <span className="font-semibold text-success">Present</span>
                          )}
                          {a.late && a.statusOverride !== "absent" ? <span className="text-warning">· {t("attendance.late")}</span> : null}
                          {a.checkOutMethod === "auto" ? <span className="text-muted-foreground">· {t("attendance.autoCheckout")}</span> : null}
                          {a.corrected ? <span className="text-muted-foreground">· Corrected</span> : null}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                        {a.statusOverride === "absent"
                          ? a.correctionReason ? `Reason: ${a.correctionReason}` : "Marked absent by admin"
                          : `${formatIstTime(a.checkInAt)} – ${formatIstTime(a.checkOutAt)} · ${formatDurationMinutes(worked)}`}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card className="rounded-2xl">
          <CardHeader><CardTitle>{t("attendance.leaves")}</CardTitle></CardHeader>
          <CardContent>
            {leaves.status === "error" ? (
              <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">{t("attendance.loadFailed")}</p>
            ) : leaves.status === "loading" ? (
              <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground"><Loader2Icon className="size-4 animate-spin" /> {t("common.loading")}</div>
            ) : (leaves.data ?? []).length === 0 ? (
              <EmptyState size="compact" icon={UserCheckIcon} title={t("attendance.noLeaves")} />
            ) : (
              <ul className="space-y-2">
                {(leaves.data ?? []).map((l) => (
                  <li key={l.id} className="rounded-xl border border-border/75 bg-muted/30 p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium tabular-nums">{l.from} → {l.to}</span>
                      <Badge tone={l.status === "approved" ? "success" : l.status === "rejected" ? "danger" : "neutral"}>{t(`leave.${l.status}`)}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{l.reason}</p>
                    {l.decisionNote ? (
                      <p className="mt-1 text-xs text-muted-foreground">{t("staffPortal.adminDecisionNote", { note: l.decisionNote })}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </PortalPage>
  );
}

/** Shared self-service profile used by staff and dealers. */
export function SelfProfile({ extra }: { extra?: React.ReactNode }) {
  const { t } = useI18n();
  const { profile, refreshProfile } = useAuth();
  const { run } = useCommand("updateMyProfile", { success: t("common.saved") });
  const staffDoc = useLiveDoc<StaffProfile>(
    profile?.role === "staff" ? `staffProfiles/${profile.uid}` : null,
    [profile?.uid, profile?.role],
  );
  if (!profile) return null;
  const sp = staffDoc.data;
  const completionFields = sp ? [sp.name, sp.email, sp.phone, sp.designation, sp.department, sp.employeeId, sp.joiningDate] : [];
  const completionPct = completionFields.length ? Math.round((completionFields.filter(Boolean).length / completionFields.length) * 100) : null;

  return (
    <PortalPage title={t("nav.items.profile")} description={profile.email ?? profile.phone ?? ""}>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t("profile.details")}</CardTitle></CardHeader>
          <CardContent>
            <SchemaForm testId="profile-form" schema={S.updateMyProfileSchema} submitLabel={t("common.saveChanges")} initial={{ displayName: profile.displayName, preferredLocale: profile.preferredLocale }}
              onSubmit={async (input) => { const r = await run(input); if (r.ok) await refreshProfile(); }}
              fields={[
                { name: "displayName", label: t("common.name"), type: "text", required: true },
                { name: "preferredLocale", label: t("fields.language"), type: "select", options: SUPPORTED_LOCALES.map((l) => ({ value: l, label: LOCALE_NATIVE_NAMES[l] })) },
              ]} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("profile.preferences")}</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap items-center gap-6 text-sm">
            <span className="flex items-center gap-2">{t("shell.language")} <LanguageSwitcher /></span>
            <span className="flex items-center gap-2">{t("shell.theme")} <ThemeSwitcher /></span>
            <p className="w-full text-xs text-muted-foreground">{t("profile.role")}: {t(`roles.${profile.role}`)}</p>
          </CardContent>
        </Card>
        {profile.role === "staff" && sp ? (
          <Card className="lg:col-span-2">
            <CardHeader>
              <div>
                <CardTitle>{t("staffPortal.readOnlyDetails")}</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">{t("staffPortal.readOnlyHint")}</p>
              </div>
              {completionPct !== null ? <Badge tone="outline">{t("staffPortal.profileCompletion")}: {completionPct}%</Badge> : null}
            </CardHeader>
            <CardContent>
              <DetailList items={[
                { label: t("staff.designation"), value: t(`designations.${sp.designation}` as TranslationKey) },
                { label: t("staff.employeeId"), value: sp.employeeId ?? "—" },
                { label: t("staff.department"), value: sp.department ?? "—" },
                { label: t("staff.joiningDate"), value: sp.joiningDate ?? "—" },
                { label: t("common.email"), value: sp.email },
                { label: t("common.phone"), value: formatPhone(sp.phone) },
              ]} />
            </CardContent>
          </Card>
        ) : null}
        {extra}
      </div>
    </PortalPage>
  );
}

/** Technician availability for automatic assignment of new repairs. */
function AvailabilityToggle({ availability, loading }: { availability?: "available" | "away"; loading: boolean }) {
  const { t } = useI18n();
  const { run, pending } = useCommand("setMyAvailability", { silent: true });
  const on = availability !== "away";
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4" data-testid="availability-toggle">
      <span className="min-w-0">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <span className={on ? "live-dot" : "inline-block size-2 rounded-full bg-muted-foreground/40"} aria-hidden="true" />
          {on ? t("availability.available") : t("availability.away")}
        </span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{on ? t("availability.availableHint") : t("availability.awayHint")}</span>
      </span>
      <Switch checked={on} disabled={loading || pending} onCheckedChange={(v) => void run({ availability: v ? "available" : "away" })} aria-label={t("availability.label")} />
    </div>
  );
}
