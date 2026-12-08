"use client";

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
import { useState } from "react";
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
import { formatDate, formatDateTime, greetingKeyFor, hourInBusinessTimezone, toBusinessDateKey } from "@/lib/utils/format";
import { AttendanceReports } from "@/features/attendance/attendance-reports";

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

function time(ts: { toDate(): Date } | null | undefined) {
  return ts ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(ts.toDate()) : "—";
}

function isOverdueJob(job: ServiceJobDoc, nowMs: number): boolean {
  if (TERMINAL_STATUSES.includes(job.status)) return false;
  const etaMs = job.estimatedDeliveryAt?.toMillis?.() ?? 0;
  return etaMs > 0 && etaMs < nowMs;
}

function AttendanceCard() {
  const { t } = useI18n();
  const { profile } = useAuth();
  const today = toBusinessDateKey(new Date());
  const rec = useLiveDoc<AttendanceDoc>(profile ? `attendance/${profile.uid}_${today}` : null, [profile?.uid, today]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const a = rec.data;
  // Never offer Check in / Check out until today's record has actually loaded: offering it on a failed
  // or pending read lets staff press it twice and hit "already checked in".
  if (rec.status !== "success") {
    return (
      <Card>
        <CardHeader><CardTitle>{t("attendance.today")}</CardTitle></CardHeader>
        <CardContent>
          {rec.status === "loading"
            ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2Icon className="size-4 animate-spin" /> {t("common.loading")}</p>
            : <p role="alert" className="text-sm text-destructive">{t("attendance.loadFailed")}</p>}
        </CardContent>
      </Card>
    );
  }
  return (
    <Card data-testid="attendance-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ScanFaceIcon className="size-5 text-primary" aria-hidden="true" /> {t("attendance.today")}</CardTitle>
        <Badge tone="outline" className="gap-1 tabular-nums"><ClockIcon className="size-3.5" aria-hidden="true" /> {t("attendance.workingHours")}</Badge>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl bg-muted px-3 py-2.5">
            <p className="text-xs text-muted-foreground">{t("attendance.checkIn")}</p>
            <p className="font-semibold tabular-nums">{time(a?.checkInAt)}</p>
            {a?.late ? <Badge tone="warning" className="mt-1">{t("attendance.late")}</Badge> : null}
          </div>
          <div className="rounded-xl bg-muted px-3 py-2.5">
            <p className="text-xs text-muted-foreground">{t("attendance.checkOut")}</p>
            <p className="font-semibold tabular-nums">{time(a?.checkOutAt)}</p>
            {a?.checkOutMethod === "auto" ? <Badge tone="neutral" className="mt-1">{t("attendance.autoCheckout")}</Badge> : null}
          </div>
        </div>
        {a?.checkInMethod === "auto" && !a.checkOutAt ? <p className="rounded-lg bg-warning-soft px-2.5 py-1.5 text-xs text-warning-soft-foreground">{t("attendance.autoCheckinStaff")}</p> : null}
        {a?.checkInAt ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {a.verification === "photo_blink" ? <CheckCircle2Icon className="size-3.5 text-success" aria-hidden="true" /> : <AlertTriangleIcon className="size-3.5 text-warning" aria-hidden="true" />}
            {t(`attendance.verification.${a.verification ?? "none"}` as never)}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {!a?.checkInAt || (a.checkInMethod === "auto" && !a.checkOutAt) ? (
            <Button className="press-effect" onClick={() => setCameraOpen(true)} data-testid="check-in"><CameraIcon /> {t("attendance.checkInNow")}</Button>
          ) : null}
          {a?.checkInAt && !a.checkOutAt ? <CommandButton command="checkOut" input={{}} label={<><LogOutIcon /> {t("attendance.checkOutNow")}</>} success={t("attendance.checkedOut")} testId="check-out" /> : null}
        </div>
        <p className="text-xs text-muted-foreground">{t("attendance.autoCheckoutNote")}</p>
        <AttendanceCheckInDialog open={cameraOpen} onOpenChange={setCameraOpen} />
      </CardContent>
    </Card>
  );
}

export function StaffDashboard() {
  const { t, locale } = useI18n();
  const { profile } = useAuth();
  const jobs = useMyJobs();
  const staffProfile = useLiveDoc<StaffProfile>(
    profile?.role === "staff" ? `staffProfiles/${profile.uid}` : null,
    [profile?.uid, profile?.role],
  );
  const notifications = useLiveCollection<InAppNotificationDoc>(
    profile ? "notifications" : null,
    [where("recipientUid", "==", profile?.uid ?? "-"), orderBy("createdAt", "desc")],
    [profile?.uid],
    15,
  );

  const [nowMs] = useState(() => Date.now());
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
    { href: "/staff/my-jobs", label: t("nav.items.myJobs"), icon: ClipboardListIcon, tone: "bg-primary-soft text-primary", value: activeCount },
    { href: "/staff/history", label: t("nav.items.myHistory"), icon: HistoryIcon, tone: "bg-success-soft text-success", value: historyCount },
    { href: "/staff/attendance", label: t("nav.items.attendance"), icon: UserCheckIcon, tone: "bg-purple-soft text-purple", value: null },
    { href: "/staff/profile", label: t("nav.items.profile"), icon: UserCircleIcon, tone: "bg-primary-soft text-primary", value: null },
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
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge tone="outline" className="gap-1.5">
          <CalendarIcon className="size-3.5" aria-hidden="true" />
          {t("staffPortal.todayDate", { date: formatDate(`${todayKey}T12:00:00+05:30`, locale) })}
        </Badge>
        {sp?.designation ? <Badge tone="neutral">{t(`designations.${sp.designation}` as TranslationKey)}</Badge> : null}
        {sp?.employeeId ? (
          <Badge tone="outline" className="gap-1 font-mono">
            <IdCardIcon className="size-3.5" aria-hidden="true" />
            {t("staffPortal.employeeCode", { id: sp.employeeId })}
          </Badge>
        ) : null}
      </div>

      {/* Primary action: start working straight away */}
      <Link
        href="/staff/repair"
        data-testid="staff-repair-laptop"
        className="press-effect group relative flex items-center justify-between gap-4 overflow-hidden rounded-2xl bg-primary bg-[linear-gradient(120deg,#0875e1_0%,#0756bd_100%)] px-5 py-5 text-primary-foreground shadow-[0_14px_30px_-14px_rgb(8_117_225/0.7)] transition-shadow duration-200 hover:shadow-[0_18px_36px_-14px_rgb(8_117_225/0.8)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none sm:px-7 sm:py-6 dark:bg-none"
      >
        <span className="flex items-center gap-4">
          <span className="flex size-12 items-center justify-center rounded-xl bg-white/15"><WrenchIcon className="size-6" aria-hidden="true" /></span>
          <span>
            <span className="block text-lg font-bold tracking-wide uppercase sm:text-xl">{t("nav.items.repairLaptop")}</span>
            <span className="block text-sm text-white/80">{t("staffPortal.openJobs", { count: activeCount })}</span>
          </span>
        </span>
        <ArrowRightIcon className="size-6 shrink-0 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
      </Link>

      <AvailabilityToggle availability={staffProfile.data?.availability} loading={staffProfile.status === "loading"} />

      <Link
        href="/staff/repair/new"
        data-testid="staff-register-laptop"
        className="press-effect liquid-card card-interactive flex items-center justify-between gap-4 rounded-2xl px-5 py-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:px-7"
      >
        <span className="flex items-center gap-4">
          <span className="flex size-11 items-center justify-center rounded-xl bg-success-soft text-success-soft-foreground"><PlusIcon className="size-5" aria-hidden="true" /></span>
          <span>
            <span className="block text-base font-semibold text-navy dark:text-foreground">{t("register.button")}</span>
            <span className="block text-sm text-muted-foreground">{t("register.description")}</span>
          </span>
        </span>
        <ArrowRightIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>

      {/* Quick actions */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" aria-label={t("staffPortal.quickActions")}>
        {quick.map((q) => (
          <Link key={q.href} href={q.href} className="liquid-card card-interactive press-effect flex flex-col items-center gap-2 rounded-2xl px-3 py-4 text-center focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" data-testid={q.href === "/staff/my-jobs" ? "staff-assigned" : undefined}>
            <span className={`flex size-11 items-center justify-center rounded-xl ${q.tone}`}><q.icon className="size-5" aria-hidden="true" /></span>
            <span className="text-sm font-semibold text-navy dark:text-foreground">{q.label}</span>
            {q.value !== null ? <span className="text-xs text-muted-foreground tabular-nums">{q.value}</span> : null}
          </Link>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <AttendanceCard />
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>{t("staffPortal.newAssignments")}</CardTitle></CardHeader>
          <CardContent>
            {fresh.length === 0 ? <EmptyState size="compact" icon={ClipboardListIcon} title={t("staffPortal.noNew")} /> : (
              <ul className="divide-y divide-border">{fresh.map((j) => (
                <li key={j.id} className="flex items-center justify-between gap-3 rounded-md px-2 py-2.5 text-sm transition-colors duration-150 hover:bg-muted/45">
                  <Link href={`/staff/job-details/${j.id}`} className="font-mono text-xs font-semibold text-primary hover:underline">{j.repairId ?? j.code}</Link>
                  <span className="flex-1 truncate">{j.laptop.brand} {j.laptop.model}{problemSummary(j.problems, j.problemDescription) ? ` — ${problemSummary(j.problems, j.problemDescription)}` : ""}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{j.updatedAt ? formatDate(j.updatedAt.toDate(), locale) : ""}</span>
                </li>
              ))}</ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {t("staffPortal.urgentTasks")}
              {overdue.length > 0 ? <Badge tone="danger">{overdue.length}</Badge> : null}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {overdue.length === 0 ? <EmptyState size="compact" icon={AlertTriangleIcon} title={t("staffPortal.noUrgent")} /> : (
              <ul className="divide-y divide-border">{overdue.slice(0, 8).map((j) => (
                <li key={j.id} className="flex items-center justify-between gap-3 rounded-md px-2 py-2.5 text-sm transition-colors duration-150 hover:bg-muted/45">
                  <Link href={`/staff/job-details/${j.id}`} className="font-mono text-xs font-semibold text-primary hover:underline">{j.repairId ?? j.code}</Link>
                  <span className="flex-1 truncate">{j.customerName} · {j.laptop.brand} {j.laptop.model}</span>
                  <Badge tone="danger">{j.estimatedDeliveryAt ? formatDate(j.estimatedDeliveryAt.toDate(), locale) : ""}</Badge>
                </li>
              ))}</ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {t("staffPortal.notifications")}
              {unreadCount > 0 ? <Badge tone="warning">{unreadCount}</Badge> : null}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {(notifications.data ?? []).length === 0 ? <EmptyState size="compact" icon={BellIcon} title={t("staffPortal.noNotifications")} /> : (
              <ul className="divide-y divide-border">{(notifications.data ?? []).slice(0, 8).map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className={item.read ? "text-muted-foreground" : "font-medium text-foreground"}>
                      {item.link ? <Link href={item.link} className="hover:underline">{item.title}</Link> : item.title}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{item.body}</p>
                    {item.createdAt ? <p className="mt-0.5 text-[11px] text-muted-foreground">{formatDateTime(item.createdAt.toDate(), locale)}</p> : null}
                  </div>
                  {!item.read ? (
                    <CommandButton
                      command="markNotificationRead"
                      input={{ notificationId: item.id }}
                      label={t("staffPortal.markRead")}
                      variant="ghost"
                      success={t("common.saved")}
                    />
                  ) : null}
                </li>
              ))}</ul>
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
  const history = useLiveCollection<AttendanceDoc>(profile ? "attendance" : null, [where("staffId", "==", profile?.uid ?? "-"), orderBy("date", "desc")], [profile?.uid], 62);
  const leaves = useLiveCollection<LeaveRequestDoc>(profile ? "leaveRequests" : null, [where("staffId", "==", profile?.uid ?? "-"), orderBy("createdAt", "desc")], [profile?.uid], 50);


  return (
    <PortalPage title={t("nav.items.attendance")} description={t("staffPortal.attendanceHint")} actions={
      <ActionDialog command="requestLeave" title={t("attendance.requestLeave")} triggerLabel={t("attendance.requestLeave")} triggerVariant="outline" schema={S.leaveRequestSchema} success={t("attendance.leaveRequested")} fields={[
        { name: "from", label: t("common.from"), type: "date", required: true },
        { name: "to", label: t("common.to"), type: "date", required: true },
        { name: "reason", label: t("common.reason"), type: "text", required: true },
      ]} />
    }>
      <div className="grid gap-4 lg:grid-cols-2">
        <AttendanceCard />
      </div>
      {profile ? <AttendanceReports scope="self" selfId={profile.uid} selfName={profile.displayName} /> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t("attendance.history")}</CardTitle></CardHeader>
          <CardContent>
            {(history.data ?? []).length === 0 ? <EmptyState size="compact" icon={UserCheckIcon} title={t("attendance.none")} /> : (
              <ul className="divide-y divide-border">{(history.data ?? []).map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                  <span>{formatDate(`${a.date}T12:00:00+05:30`, locale)}</span>
                  <span className="text-muted-foreground tabular-nums">{time(a.checkInAt)} – {time(a.checkOutAt)} · {(a.workedMinutes / 60).toFixed(1)}h</span>
                  <span>{a.late ? <Badge tone="warning">{t("attendance.late")}</Badge> : null}{a.corrected ? <Badge tone="outline" className="ml-1">{t("attendance.corrected")}</Badge> : null}</span>
                </li>
              ))}</ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("attendance.leaves")}</CardTitle></CardHeader>
          <CardContent>
            {(leaves.data ?? []).length === 0 ? <EmptyState size="compact" icon={UserCheckIcon} title={t("attendance.noLeaves")} /> : (
              <ul className="divide-y divide-border">{(leaves.data ?? []).map((l) => (
                <li key={l.id} className="flex flex-col gap-1 py-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span>{l.from} → {l.to} · {l.reason}</span>
                    <Badge tone={l.status === "approved" ? "success" : l.status === "rejected" ? "danger" : "neutral"}>{t(`leave.${l.status}`)}</Badge>
                  </div>
                  {l.decisionNote ? (
                    <p className="text-xs text-muted-foreground">{t("staffPortal.adminDecisionNote", { note: l.decisionNote })}</p>
                  ) : null}
                </li>
              ))}</ul>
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
                { label: t("common.phone"), value: sp.phone },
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
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-card px-4 py-3.5 sm:px-5" data-testid="availability-toggle">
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
