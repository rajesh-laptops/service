"use client";

import { SUPPORTED_LOCALES, type ServiceStatus } from "@lsc/constants";
import type { AttendanceDoc, InAppNotificationDoc, LeaveRequestDoc, ServiceJobDoc, StaffProfile } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy, where } from "firebase/firestore";
import {
  AlertTriangleIcon,
  BellIcon,
  CalendarIcon,
  CheckCircle2Icon,
  ClipboardListIcon,
  FlaskConicalIcon,
  IdCardIcon,
  LogInIcon,
  LogOutIcon,
  PackageIcon,
  StethoscopeIcon,
  UserCheckIcon,
  WrenchIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { PortalPage } from "@/components/app/page";
import { SchemaForm } from "@/components/app/schema-form";
import { StatCard } from "@/components/dashboard/stat-card";
import { DetailList } from "@/components/dialogs/detail-drawer";
import { EmptyState } from "@/components/feedback/empty-state";
import { ServiceStatusBadge } from "@/components/feedback/status-badge";
import { LanguageSwitcher } from "@/components/navigation/language-switcher";
import { ThemeSwitcher } from "@/components/navigation/theme-switcher";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/auth-provider";
import { ServicesTable, WalkInDialog } from "@/features/admin/operations";
import { useCommand } from "@/hooks/use-command";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDate, formatDateTime, toBusinessDateKey } from "@/lib/utils/format";

export const STAFF_QUEUES = {
  diagnosis: ["ASSIGNED_TO_TECHNICIAN", "DIAGNOSIS_PENDING", "DIAGNOSIS_IN_PROGRESS"],
  estimates: ["DIAGNOSIS_COMPLETED", "ESTIMATE_PREPARED", "AWAITING_CUSTOMER_APPROVAL", "REJECTED"],
  repair: ["APPROVED", "REPAIR_PENDING", "REPAIR_IN_PROGRESS", "PARTS_RECEIVED", "TESTING_FAILED"],
  testing: ["REPAIR_COMPLETED", "QUALITY_TESTING", "TESTING_PASSED"],
  parts: ["PARTS_REQUIRED", "PARTS_ORDERED", "PARTS_RECEIVED"],
  history: ["DELIVERED", "WARRANTY_ACTIVE", "CLOSED", "CANCELLED"],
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
  const a = rec.data;
  return (
    <Card>
      <CardHeader><CardTitle>{t("attendance.today")}</CardTitle></CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm">
          <p>
            {t("attendance.checkIn")}: <span className="font-semibold tabular-nums">{time(a?.checkInAt)}</span>
            {a?.late ? <Badge tone="warning" className="ml-2">{t("attendance.late")}</Badge> : null}
          </p>
          <p>{t("attendance.checkOut")}: <span className="font-semibold tabular-nums">{time(a?.checkOutAt)}</span></p>
        </div>
        <div className="flex gap-2">
          {!a?.checkInAt ? <CommandButton command="checkIn" input={{}} label={<><LogInIcon /> {t("attendance.checkInNow")}</>} success={t("attendance.checkedIn")} variant="accent" testId="check-in" /> : null}
          {a?.checkInAt && !a.checkOutAt ? <CommandButton command="checkOut" input={{}} label={<><LogOutIcon /> {t("attendance.checkOutNow")}</>} success={t("attendance.checkedOut")} testId="check-out" /> : null}
        </div>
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
  const n = (q: ServiceStatus[]) => mine.filter((j) => q.includes(j.status)).length;
  const activeCount = mine.filter((j) => !TERMINAL_STATUSES.includes(j.status)).length;
  const completedCount = mine.filter((j) => ["DELIVERED", "WARRANTY_ACTIVE", "CLOSED"].includes(j.status)).length;
  const fresh = mine.filter((j) => j.status === "ASSIGNED_TO_TECHNICIAN");
  const overdue = mine.filter((j) => isOverdueJob(j, nowMs));
  const unreadCount = (notifications.data ?? []).filter((item) => !item.read).length;
  const canCreateService = profile?.role === "admin" || Boolean(profile?.permissions?.includes("services.create"));
  const sp = staffProfile.data;

  return (
    <PortalPage
      title={t("staffPortal.welcome", { name: profile?.displayName ?? "" })}
      description={t("staffPortal.subtitle")}
      actions={canCreateService ? <WalkInDialog basePath="/staff/job-details" triggerLabel={t("staffPortal.addNewLaptop")} /> : null}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge tone="outline" className="gap-1.5">
          <CalendarIcon className="size-3.5" aria-hidden="true" />
          {t("staffPortal.todayDate", { date: formatDate(`${todayKey}T12:00:00+05:30`, locale) })}
        </Badge>
        {sp?.designation ? (
          <Badge tone="neutral">{t(`designations.${sp.designation}` as TranslationKey)}</Badge>
        ) : null}
        {sp?.employeeId ? (
          <Badge tone="outline" className="gap-1 font-mono">
            <IdCardIcon className="size-3.5" aria-hidden="true" />
            {t("staffPortal.employeeCode", { id: sp.employeeId })}
          </Badge>
        ) : null}
        {sp?.department ? <Badge tone="outline">{sp.department}</Badge> : null}
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/staff/my-jobs" className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <StatCard testId="staff-assigned" label={t("staffPortal.assigned")} value={activeCount} icon={ClipboardListIcon} tone="orange" className="p-4" />
        </Link>
        <Link href="/staff/diagnosis" className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <StatCard label={t("nav.items.diagnosis")} value={n(STAFF_QUEUES.diagnosis!)} icon={StethoscopeIcon} tone="blue" className="p-4" />
        </Link>
        <Link href="/staff/estimates" className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <StatCard label={t("staffPortal.awaitingApproval")} value={n(["AWAITING_CUSTOMER_APPROVAL"])} icon={ClipboardListIcon} tone="amber" className="p-4" />
        </Link>
        <Link href="/staff/repair-updates" className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <StatCard label={t("dashboard.stats.inRepair")} value={n(STAFF_QUEUES.repair!)} icon={WrenchIcon} tone="navy" className="p-4" />
        </Link>
        <Link href="/staff/parts" className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <StatCard label={t("dashboard.stats.partsPending")} value={n(["PARTS_REQUIRED", "PARTS_ORDERED"])} icon={PackageIcon} tone="amber" className="p-4" />
        </Link>
        <Link href="/staff/testing" className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <StatCard label={t("dashboard.stats.testingPending")} value={n(["REPAIR_COMPLETED", "QUALITY_TESTING"])} icon={FlaskConicalIcon} tone="blue" className="p-4" />
        </Link>
        <Link href="/staff/history" className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <StatCard label={t("staffPortal.completedRepairs")} value={completedCount} icon={CheckCircle2Icon} tone="green" className="p-4" />
        </Link>
        <Link href="/staff/my-jobs" className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <StatCard label={t("staffPortal.overdueJobs")} value={overdue.length} icon={AlertTriangleIcon} tone={overdue.length > 0 ? "orange" : "navy"} className="p-4" />
        </Link>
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
                  <span className="flex-1 truncate">{j.laptop.brand} {j.laptop.model} — {j.problemDescription}</span>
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

      <Card>
        <CardHeader><CardTitle>{t("staffPortal.workload")}</CardTitle></CardHeader>
        <CardContent>
          {mine.length === 0 ? <EmptyState size="compact" icon={WrenchIcon} title={t("staffPortal.noJobs")} /> : (
            <ul className="divide-y divide-border">{mine.slice(0, 12).map((j) => (
              <li key={j.id} className="flex items-center justify-between gap-3 rounded-md px-2 py-2.5 text-sm transition-colors duration-150 hover:bg-muted/45">
                <Link href={`/staff/job-details/${j.id}`} className="font-mono text-xs font-semibold text-primary hover:underline">{j.repairId ?? j.code}</Link>
                <span className="flex-1 truncate">{j.customerName} · {j.laptop.brand} {j.laptop.model}</span>
                <ServiceStatusBadge status={j.status} />
              </li>
            ))}</ul>
          )}
        </CardContent>
      </Card>
    </PortalPage>
  );
}

export function StaffJobs({ queue }: { queue?: keyof typeof STAFF_QUEUES }) {
  const { t } = useI18n();
  const { profile } = useAuth();
  const titles = {
    diagnosis: "nav.items.diagnosis",
    estimates: "nav.items.estimates",
    repair: "nav.items.repairUpdates",
    testing: "nav.items.testing",
    parts: "nav.items.parts",
    history: "nav.items.serviceHistory",
  } as const;
  return (
    <ServicesTable
      constraints={[where("assignedTechnicianId", "==", profile?.uid ?? "-"), orderBy("updatedAt", "desc")]}
      deps={[profile?.uid]}
      basePath="/staff/job-details"
      title={queue ? t(titles[queue]) : t("nav.items.myJobs")}
      description={queue === "history" ? t("staffPortal.historyHint") : queue ? t(`staffPortal.queues.${queue}`) : t("staffPortal.myJobsHint")}
      statuses={queue ? STAFF_QUEUES[queue] : undefined}
      actions={queue === "parts" ? <Link className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline" href="/staff/my-jobs"><PackageIcon className="size-4" />{t("nav.items.myJobs")}</Link> : null}
    />
  );
}

export function StaffAttendance() {
  const { t, locale } = useI18n();
  const { profile } = useAuth();
  const history = useLiveCollection<AttendanceDoc>(profile ? "attendance" : null, [where("staffId", "==", profile?.uid ?? "-"), orderBy("date", "desc")], [profile?.uid], 62);
  const leaves = useLiveCollection<LeaveRequestDoc>(profile ? "leaveRequests" : null, [where("staffId", "==", profile?.uid ?? "-"), orderBy("createdAt", "desc")], [profile?.uid], 50);

  const month = toBusinessDateKey(new Date()).slice(0, 7);
  const monthRows = (history.data ?? []).filter((a) => a.date.startsWith(month));
  const monthDays = monthRows.length;
  const monthLate = monthRows.filter((a) => a.late).length;
  const monthMinutes = monthRows.reduce((sum, a) => sum + (a.workedMinutes ?? 0), 0);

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
        <Card>
          <CardHeader><CardTitle>{t("staffPortal.monthlySummary", { month })}</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">{t("attendance.days")}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">{monthDays}</p>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">{t("attendance.lateDays")}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">{monthLate}</p>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">{t("attendance.hours")}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">{(monthMinutes / 60).toFixed(1)}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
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
