"use client";

import { SUPPORTED_LOCALES, type ServiceStatus } from "@lsc/constants";
import type { AttendanceDoc, LeaveRequestDoc, ServiceJobDoc } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy, where } from "firebase/firestore";
import { ClipboardListIcon, FlaskConicalIcon, LogInIcon, LogOutIcon, PackageIcon, StethoscopeIcon, UserCheckIcon, WrenchIcon } from "lucide-react";
import Link from "next/link";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { PortalPage } from "@/components/app/page";
import { SchemaForm } from "@/components/app/schema-form";
import { StatCard } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/feedback/empty-state";
import { ServiceStatusBadge } from "@/components/feedback/status-badge";
import { LanguageSwitcher } from "@/components/navigation/language-switcher";
import { ThemeSwitcher } from "@/components/navigation/theme-switcher";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/auth-provider";
import { ServicesTable } from "@/features/admin/operations";
import { useCommand } from "@/hooks/use-command";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/provider";
import { formatDate, toBusinessDateKey } from "@/lib/utils/format";

export const STAFF_QUEUES = {
  diagnosis: ["ASSIGNED_TO_TECHNICIAN", "DIAGNOSIS_PENDING", "DIAGNOSIS_IN_PROGRESS"],
  estimates: ["DIAGNOSIS_COMPLETED", "ESTIMATE_PREPARED", "AWAITING_CUSTOMER_APPROVAL", "REJECTED"],
  repair: ["APPROVED", "REPAIR_PENDING", "REPAIR_IN_PROGRESS", "PARTS_RECEIVED", "TESTING_FAILED"],
  testing: ["REPAIR_COMPLETED", "QUALITY_TESTING", "TESTING_PASSED"],
  parts: ["PARTS_REQUIRED", "PARTS_ORDERED", "PARTS_RECEIVED"],
  history: ["DELIVERED", "WARRANTY_ACTIVE", "CLOSED", "CANCELLED"],
} satisfies Record<string, ServiceStatus[]>;

function useMyJobs() {
  const { profile } = useAuth();
  const canView =
    !!profile &&
    (profile.role === "admin" ||
      profile.permissions?.includes("services.view") ||
      profile.permissions?.includes("services.viewAll"));
  return useLiveCollection<ServiceJobDoc>(
    canView ? "serviceJobs" : null,
    [where("assignedTechnicianId", "==", profile?.uid ?? "-"), orderBy("updatedAt", "desc")],
    [profile?.uid, canView],
  );
}

function time(ts: { toDate(): Date } | null | undefined) {
  return ts ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(ts.toDate()) : "—";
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
          <p>{t("attendance.checkIn")}: <span className="font-semibold tabular-nums">{time(a?.checkInAt)}</span>{a?.late ? <Badge tone="warning" className="ml-2">{t("attendance.late")}</Badge> : null}</p>
          <p>{t("attendance.checkOut")}: <span className="font-semibold tabular-nums">{time(a?.checkOutAt)}</span></p>
        </div>
        <div className="flex gap-2">
          {!a?.checkInAt ? <CommandButton command="checkIn" input={{}} label={<><LogInIcon /> {t("attendance.checkInNow")}</>} success={t("attendance.checkedIn")} variant="default" testId="check-in" /> : null}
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
  const mine = jobs.data ?? [];
  const n = (q: ServiceStatus[]) => mine.filter((j) => q.includes(j.status)).length;
  const fresh = mine.filter((j) => j.status === "ASSIGNED_TO_TECHNICIAN");
  return (
    <PortalPage title={t("staffPortal.welcome", { name: profile?.displayName ?? "" })} description={t("staffPortal.subtitle")}>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard testId="staff-assigned" label={t("staffPortal.assigned")} value={mine.filter((j) => !["DELIVERED", "WARRANTY_ACTIVE", "CLOSED", "CANCELLED"].includes(j.status)).length} icon={ClipboardListIcon} tone="blue" className="p-4" />
        <StatCard label={t("nav.items.diagnosis")} value={n(STAFF_QUEUES.diagnosis!)} icon={StethoscopeIcon} tone="navy" className="p-4" />
        <StatCard label={t("staffPortal.awaitingApproval")} value={n(["AWAITING_CUSTOMER_APPROVAL"])} icon={ClipboardListIcon} tone="amber" className="p-4" />
        <StatCard label={t("dashboard.stats.inRepair")} value={n(STAFF_QUEUES.repair!)} icon={WrenchIcon} tone="blue" className="p-4" />
        <StatCard label={t("dashboard.stats.testingPending")} value={n(["REPAIR_COMPLETED", "QUALITY_TESTING"])} icon={FlaskConicalIcon} tone="green" className="p-4" />
      </section>
      <div className="grid gap-4 lg:grid-cols-3">
        <AttendanceCard />
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>{t("staffPortal.newAssignments")}</CardTitle></CardHeader>
          <CardContent>
            {fresh.length === 0 ? <EmptyState size="compact" icon={ClipboardListIcon} title={t("staffPortal.noNew")} /> : (
              <ul className="divide-y divide-border">{fresh.map((j) => (
                <li key={j.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <Link href={`/staff/job-details/${j.id}`} className="font-mono text-xs text-primary hover:underline">{j.code}</Link>
                  <span className="flex-1 truncate">{j.laptop.brand} {j.laptop.model} — {j.problemDescription}</span>
                  <span className="text-xs text-muted-foreground">{j.updatedAt ? formatDate(j.updatedAt.toDate(), locale) : ""}</span>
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
              <li key={j.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <Link href={`/staff/job-details/${j.id}`} className="font-mono text-xs text-primary hover:underline">{j.code}</Link>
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
      permission="services.view"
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
  return (
    <PortalPage title={t("nav.items.attendance")} description={t("staffPortal.attendanceHint")} actions={
      <ActionDialog command="requestLeave" title={t("attendance.requestLeave")} triggerLabel={t("attendance.requestLeave")} triggerVariant="outline" schema={S.leaveRequestSchema} success={t("attendance.leaveRequested")} fields={[
        { name: "from", label: t("common.from"), type: "date", required: true },
        { name: "to", label: t("common.to"), type: "date", required: true },
        { name: "reason", label: t("common.reason"), type: "text", required: true },
      ]} />
    }>
      <AttendanceCard />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t("attendance.history")}</CardTitle></CardHeader>
          <CardContent>
            {(history.data ?? []).length === 0 ? <EmptyState size="compact" icon={UserCheckIcon} title={t("attendance.none")} /> : (
              <ul className="divide-y divide-border">{(history.data ?? []).map((a) => (
                <li key={a.id} className="flex justify-between py-2 text-sm">
                  <span>{formatDate(`${a.date}T12:00:00+05:30`, locale)}</span>
                  <span className="text-muted-foreground">{time(a.checkInAt)} – {time(a.checkOutAt)} · {(a.workedMinutes / 60).toFixed(1)}h</span>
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
                <li key={l.id} className="flex justify-between py-2 text-sm"><span>{l.from} → {l.to} · {l.reason}</span><Badge tone={l.status === "approved" ? "success" : l.status === "rejected" ? "danger" : "neutral"}>{t(`leave.${l.status}`)}</Badge></li>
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
  if (!profile) return null;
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
        {extra}
      </div>
    </PortalPage>
  );
}
