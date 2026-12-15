"use client";

import {
  dateKeysBetween,
  evaluateDay,
  formatClock12,
  holidaysBetween,
  INDIA_GAZETTED_HOLIDAYS,
  monthRange,
  onApprovedLeave,
  resolveAttendancePolicy,
  summarizeDays,
  weekRange,
  type AttendanceDayResult,
  type AttendanceDayStatus,
  type AttendancePolicy,
  type AttendanceSummary,
} from "@lsc/business-rules";
import { SETTINGS_DOC } from "@lsc/constants";
import type { AttendanceDoc, AttendanceHoliday, BusinessSettingsDoc, LeaveRequestDoc, StaffProfile } from "@lsc/shared-types";
import { where } from "firebase/firestore";
import { CalendarDaysIcon, ChevronDownIcon, ChevronUpIcon, DownloadIcon, Loader2Icon, PencilIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCommand } from "@/hooks/use-command";
import { useLiveCollection, useStaffProfiles, useLiveDoc } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import { formatDurationMinutes, formatIstTime, istMinuteOfDay, toBusinessDateKey } from "@/lib/utils/format";

type View = "day" | "week" | "month";

const STATUS_TEXT_CLASS: Record<AttendanceDayStatus, string> = {
  present: "text-success font-medium",
  half_day: "text-warning font-medium",
  absent: "text-destructive font-medium",
  leave: "text-info font-medium",
  holiday: "text-primary font-medium",
  weekly_off: "text-muted-foreground",
  in_progress: "text-info font-medium",
  upcoming: "text-muted-foreground",
  needs_review: "text-warning font-medium",
};

/** Live attendance policy (Settings → Attendance) shared by every screen. */
export function useAttendancePolicy(enabled = true): { policy: AttendancePolicy; settings: BusinessSettingsDoc | null; loading: boolean } {
  const doc = useLiveDoc<BusinessSettingsDoc>(enabled ? `businessSettings/${SETTINGS_DOC}` : null, [enabled]);
  const settings = doc.data ?? null;
  const policy = useMemo(() => resolveAttendancePolicy(settings?.attendance, settings?.holidays ?? []), [settings]);
  return { policy, settings, loading: enabled && doc.status === "loading" };
}

function rangeFor(view: View, anchor: string): { from: string; to: string } {
  if (view === "day") return { from: anchor, to: anchor };
  if (view === "week") return weekRange(anchor);
  return monthRange(anchor.slice(0, 7));
}

interface DayDetail {
  evalResult: AttendanceDayResult;
  record: AttendanceDoc | null;
}

interface StaffRow {
  id: string;
  name: string;
  days: DayDetail[];
  summary: AttendanceSummary;
}

function buildRows(
  staff: { id: string; name: string }[],
  records: AttendanceDoc[],
  leaves: LeaveRequestDoc[],
  from: string,
  to: string,
  view: View,
  policy: AttendancePolicy,
  today: string,
  currentMinute: number,
): StaffRow[] {
  const dates = dateKeysBetween(from, to);
  const byKey = new Map(records.map((r) => [`${r.staffId}_${r.date}`, r]));
  return staff.map((s) => {
    const mine = leaves.filter((l) => l.staffId === s.id);
    const days: DayDetail[] = dates.map((date) => {
      const r = byKey.get(`${s.id}_${date}`) ?? null;
      const rec = r
        ? {
            date,
            checkInMinute: (r.checkInAt ? istMinuteOfDay(r.checkInAt.toDate()) : null),
            checkOutMinute: (r.checkOutAt ? istMinuteOfDay(r.checkOutAt.toDate()) : null),
            workedMinutes: r.workedMinutes ?? 0,
            statusOverride: r.statusOverride ?? null,
            autoUnconfirmed: r.checkInMethod === "auto" && !r.corrected,
          }
        : null;
      return {
        record: r,
        evalResult: evaluateDay(date, rec, onApprovedLeave(date, mine), today, policy, currentMinute),
      };
    });
    return {
      id: s.id,
      name: s.name,
      days,
      summary: summarizeDays(
        days.map((d) => d.evalResult),
        policy,
        view === "month" ? policy.monthlyWorkingDays : undefined,
      ),
    };
  });
}

export interface AttendanceReportsProps {
  scope: "all" | "self";
  selfId?: string;
  selfName?: string;
  externalStaff?: (StaffProfile & { id: string })[];
  externalStaffLoading?: boolean;
  externalRecords?: (AttendanceDoc & { id: string })[];
  externalRecordsLoading?: boolean;
  externalRecordsError?: Error;
  externalLeaves?: (LeaveRequestDoc & { id: string })[];
  externalPolicy?: AttendancePolicy;
  externalPolicyLoading?: boolean;
}

/**
 * Live attendance reports (Day / Week / Month). Uses the exact shared attendance policy and
 * admin-corrected records across all views, with clean tabular monthly metrics and CSV export.
 */
export function AttendanceReports({
  scope,
  selfId,
  selfName,
  externalStaff,
  externalStaffLoading,
  externalRecords,
  externalRecordsLoading,
  externalRecordsError,
  externalLeaves,
  externalPolicy,
  externalPolicyLoading,
}: AttendanceReportsProps) {
  const { t, locale } = useI18n();
  const hasExternalPolicy = externalPolicy !== undefined;
  const livePolicy = useAttendancePolicy(!hasExternalPolicy);
  const policy = externalPolicy ?? livePolicy.policy;
  const policyLoading = hasExternalPolicy ? Boolean(externalPolicyLoading) : livePolicy.loading;

  // Staff see their week by default (a month is 31 rows on a phone); admins start with the month.
  const [view, setView] = useState<View>(scope === "self" ? "week" : "month");
  const [anchor, setAnchor] = useState(() => toBusinessDateKey(new Date()));
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const today = toBusinessDateKey(new Date(nowMs));
  const currentMinute = istMinuteOfDay(new Date(nowMs)) ?? 0;

  const { from, to } = rangeFor(view, anchor);
  const self = scope === "self";

  const useExternalRecords = externalRecords !== undefined;
  const useExternalLeaves = externalLeaves !== undefined;
  const useExternalStaff = externalStaff !== undefined;

  const records = useLiveCollection<AttendanceDoc>(
    useExternalRecords || (self && !selfId) ? null : "attendance",
    self
      ? [where("staffId", "==", selfId ?? "-"), where("date", ">=", from), where("date", "<=", to)]
      : [where("date", ">=", from), where("date", "<=", to)],
    [useExternalRecords, scope, selfId, from, to],
    3000,
  );
  const leaves = useLiveCollection<LeaveRequestDoc>(
    useExternalLeaves || (self && !selfId) ? null : "leaveRequests",
    self ? [where("staffId", "==", selfId ?? "-")] : [where("status", "==", "approved")],
    [useExternalLeaves, scope, selfId],
    500,
  );
  const staffList = useStaffProfiles<StaffProfile>(
    useExternalStaff || self ? null : "staffProfiles",
    [],
    [useExternalStaff, scope],
  );

  const activeRecords = useMemo(() => {
    const src = useExternalRecords ? externalRecords : (records.data ?? []);
    return useExternalRecords ? src.filter((r) => r.date >= from && r.date <= to) : src;
  }, [useExternalRecords, externalRecords, records.data, from, to]);

  const activeLeaves = useMemo(
    () => (useExternalLeaves ? externalLeaves : (leaves.data ?? [])),
    [useExternalLeaves, externalLeaves, leaves.data],
  );
  const activeStaff = useMemo(
    () => (useExternalStaff ? externalStaff : (staffList.data ?? [])),
    [useExternalStaff, externalStaff, staffList.data],
  );

  const people = useMemo(
    () =>
      self
        ? selfId
          ? [{ id: selfId, name: selfName ?? "" }]
          : []
        : activeStaff
            .filter((s) => s.status === "active")
            .map((s) => ({ id: s.id, name: s.name }))
            .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")),
    [self, selfId, selfName, activeStaff],
  );

  const rows = useMemo(
    () => buildRows(people, activeRecords, activeLeaves, from, to, view, policy, today, currentMinute),
    [people, activeRecords, activeLeaves, from, to, view, policy, today, currentMinute],
  );

  const holidays = useMemo(() => holidaysBetween(from, to, policy), [from, to, policy]);
  const [openId, setOpenId] = useState<string | null>(null);

  const recordsLoading = useExternalRecords ? Boolean(externalRecordsLoading) : records.status === "loading";
  const staffLoading = self ? false : useExternalStaff ? Boolean(externalStaffLoading) : staffList.status === "loading";
  const loading = policyLoading || recordsLoading || staffLoading;
  const recordsError = useExternalRecords ? externalRecordsError : records.status === "error" ? records.error : undefined;

  const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
    new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

  const statusLabel = (s: AttendanceDayStatus) =>
    s === "upcoming" ? t("attendance.notCheckedIn") : t(`attReport.${s}` as TranslationKey);

  const exportCsv = () => {
    const head = [
      "Staff",
      "From",
      "To",
      "Worked Hours",
      "Expected Hours",
      "Overtime Hours",
      "Present Days",
      "Half Days",
      "Approved Leave",
      "Absent Days",
      "Needs Review (auto check-in only)",
      "Late Arrivals",
      "Early Departures",
      "Payable Days",
      "Monthly Basis Days",
      "Attendance %",
    ];
    const lines = rows.map((r) => [
      r.name,
      from,
      to,
      (r.summary.workedMinutes / 60).toFixed(1),
      (r.summary.expectedMinutes / 60).toFixed(1),
      (r.summary.overtimeMinutes / 60).toFixed(1),
      r.summary.present,
      r.summary.halfDays,
      r.summary.leave,
      r.summary.absent,
      r.summary.needsReview,
      r.summary.late,
      r.summary.earlyDepartures,
      r.summary.payableDays,
      r.summary.basisDays,
      `${r.summary.attendancePercent}%`,
    ]);
    const csv = [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-${view}-${from}-to-${to}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const standardHours = Math.round((policy.standardMinutes / 60) * 10) / 10;
  const halfDayHours = Math.round((policy.halfDayBelowMinutes / 60) * 10) / 10;

  return (
    <Card data-testid="attendance-reports">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <CardTitle>{t("attReport.title")}</CardTitle>
          <CardDescription>
            {formatClock12(policy.shiftStartMin)}–{formatClock12(policy.shiftEndMin)} ({standardHours}h) · Half day &lt; {halfDayHours}h<span className="hidden sm:inline"> · Monthly basis: {policy.monthlyWorkingDays} working days</span>
          </CardDescription>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <Tabs value={view} onValueChange={(v) => setView(v as View)} className="w-full sm:w-auto">
            <TabsList className="grid w-full grid-cols-3 sm:inline-flex sm:w-auto">
              <TabsTrigger value="day">{t("attReport.day")}</TabsTrigger>
              <TabsTrigger value="week">{t("attReport.week")}</TabsTrigger>
              <TabsTrigger value="month">{t("attReport.month")}</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex items-center gap-2">
            {view === "month" ? (
              <Input
                type="month"
                value={anchor.slice(0, 7)}
                onChange={(e) => e.target.value && setAnchor(`${e.target.value}-01`)}
                className="h-10 flex-1 sm:w-40 sm:flex-none"
                aria-label={t("attReport.month")}
              />
            ) : (
              <Input
                type="date"
                value={anchor}
                onChange={(e) => e.target.value && setAnchor(e.target.value)}
                className="h-10 flex-1 sm:w-44 sm:flex-none"
                aria-label={t("fields.date")}
              />
            )}
            {!self && rows.length > 0 ? (
              <Button variant="outline" size="default" onClick={exportCsv} data-testid="attendance-export-csv">
                <DownloadIcon /> Export CSV
              </Button>
            ) : null}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="font-medium text-foreground tabular-nums">
            {fmtDay(from, { day: "numeric", month: "short", year: "numeric" })}
            {from !== to ? ` – ${fmtDay(to, { day: "numeric", month: "short", year: "numeric" })}` : ""}
          </span>
          {holidays.length > 0 ? (
            <>
              <span aria-hidden="true">·</span>
              <span>
                {t("attReport.holidaysInRange")}: {holidays.map((h) => `${fmtDay(h.date, { day: "numeric", month: "short" })} (${h.name})`).join(", ")}
              </span>
            </>
          ) : null}
        </div>

        {recordsError ? (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
            {t("attendance.loadFailed")}
          </p>
        ) : loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2Icon className="size-4 animate-spin" /> {t("common.loading")}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState size="compact" icon={CalendarDaysIcon} title={t("attendance.none")} />
        ) : view === "day" ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-3.5 py-2.5">Staff</th>
                  <th className="px-3.5 py-2.5">Check-in</th>
                  <th className="px-3.5 py-2.5">Check-out</th>
                  <th className="px-3.5 py-2.5 text-right">Worked</th>
                  <th className="px-3.5 py-2.5 text-right">Overtime</th>
                  <th className="px-3.5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => {
                  const detail = r.days[0]!;
                  const d = detail.evalResult;
                  const rec = detail.record;
                  return (
                    <tr key={r.id} className="hover:bg-muted/25">
                      <td className="px-3.5 py-2.5 font-medium text-foreground">{r.name}</td>
                      <td className="px-3.5 py-2.5 tabular-nums text-muted-foreground">{formatIstTime(rec?.checkInAt)}</td>
                      <td className="px-3.5 py-2.5 tabular-nums text-muted-foreground">{formatIstTime(rec?.checkOutAt)}</td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums">{d.workedMinutes > 0 ? formatDurationMinutes(d.workedMinutes) : "—"}</td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums text-muted-foreground">
                        {d.overtimeMinutes > 0 ? formatDurationMinutes(d.overtimeMinutes) : "—"}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className={STATUS_TEXT_CLASS[d.status]} title={d.holiday?.name}>
                            {statusLabel(d.status)}
                          </span>
                          {d.late ? <span className="text-warning">· Late ({d.lateMinutes}m)</span> : null}
                          {d.earlyDeparture ? <span className="text-warning">· Early out ({d.earlyMinutes}m)</span> : null}
                          {rec?.corrected ? <span className="text-muted-foreground">· Corrected</span> : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            {/* Desktop tabular summary */}
            <div className="hidden overflow-x-auto rounded-lg border border-border md:block">
              <table className="w-full min-w-[820px] text-left text-sm" data-testid="attendance-report-table">
                <thead className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5">Staff</th>
                    <th className="px-3 py-2.5 text-right">Worked</th>
                    <th className="px-3 py-2.5 text-right">Expected</th>
                    <th className="px-3 py-2.5 text-right">Overtime</th>
                    <th className="px-3 py-2.5 text-right">Present</th>
                    <th className="px-3 py-2.5 text-right">Half Day</th>
                    <th className="px-3 py-2.5 text-right">Absent</th>
                    <th className="px-3 py-2.5 text-right" title="Only an automatic 11:00 check-in: confirm present or mark absent">Review</th>
                    <th className="px-3 py-2.5 text-right">Late</th>
                    <th className="px-3 py-2.5 text-right">Early Out</th>
                    <th className="px-3 py-2.5 text-right" title={t("attReport.percentHint")}>
                      Attendance ({view === "month" ? `/${policy.monthlyWorkingDays}d` : "%"})
                    </th>
                    <th className="w-9 px-2 py-2.5" aria-label="Details" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((r) => {
                    const expanded = openId === r.id || self;
                    return (
                      <Fragment key={r.id}>
                        <tr
                          onClick={() => !self && setOpenId(openId === r.id ? null : r.id)}
                          className={cn("transition-colors hover:bg-muted/30", !self && "cursor-pointer")}
                        >
                          <td className="px-3 py-2.5 font-medium text-foreground">{r.name}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{formatDurationMinutes(r.summary.workedMinutes)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{formatDurationMinutes(r.summary.expectedMinutes)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{r.summary.overtimeMinutes > 0 ? formatDurationMinutes(r.summary.overtimeMinutes) : "0h 00m"}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-success font-medium">{r.summary.present}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-warning font-medium">{r.summary.halfDays}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-destructive font-medium">{r.summary.absent}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-warning font-medium">{r.summary.needsReview}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{r.summary.late}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{r.summary.earlyDepartures}</td>
                          <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                            {r.summary.attendancePercent}%
                            <span className="ml-1 text-xs font-normal text-muted-foreground">
                              ({r.summary.payableDays}/{r.summary.basisDays})
                            </span>
                          </td>
                          <td className="px-2 py-2.5 text-muted-foreground">
                            {!self ? (expanded ? <ChevronUpIcon className="size-4" /> : <ChevronDownIcon className="size-4" />) : null}
                          </td>
                        </tr>
                        {expanded ? (
                          <tr className="bg-muted/20">
                            <td colSpan={11} className="p-3">
                              <DayBreakdownList days={r.days} fmtDay={fmtDay} statusLabel={statusLabel} />
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked cards */}
            <div className="space-y-3 md:hidden">
              {rows.map((r) => {
                const expanded = openId === r.id || self;
                return (
                  <div key={r.id} className="rounded-xl border border-border bg-card">
                    <button
                      type="button"
                      onClick={() => !self && setOpenId(openId === r.id ? null : r.id)}
                      aria-expanded={expanded}
                      className="w-full space-y-2.5 p-3.5 text-left"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-foreground">{r.name}</span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">
                          {r.summary.attendancePercent}%{" "}
                          <span className="text-xs font-normal text-muted-foreground">
                            ({r.summary.payableDays}/{r.summary.basisDays})
                          </span>
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                        <div>
                          <span className="block text-muted-foreground">Worked</span>
                          <span className="font-medium text-foreground">{formatDurationMinutes(r.summary.workedMinutes)}</span>
                        </div>
                        <div>
                          <span className="block text-muted-foreground">Expected</span>
                          <span className="font-medium text-foreground">{formatDurationMinutes(r.summary.expectedMinutes)}</span>
                        </div>
                        <div>
                          <span className="block text-muted-foreground">Overtime</span>
                          <span className="font-medium text-foreground">{formatDurationMinutes(r.summary.overtimeMinutes)}</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/60 pt-2 text-xs tabular-nums text-muted-foreground">
                        <span className="text-success font-medium">Present {r.summary.present}</span>
                        <span className="text-warning font-medium">Half {r.summary.halfDays}</span>
                        <span className="text-destructive font-medium">Absent {r.summary.absent}</span>
                        {r.summary.needsReview ? <span className="text-warning font-medium">Review {r.summary.needsReview}</span> : null}
                        <span>Late {r.summary.late}</span>
                        <span>Early {r.summary.earlyDepartures}</span>
                      </div>
                    </button>
                    {expanded ? (
                      <div className="border-t border-border p-3">
                        <DayBreakdownList days={r.days} fmtDay={fmtDay} statusLabel={statusLabel} />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </>
        )}

      </CardContent>
    </Card>
  );
}

function DayBreakdownList({
  days,
  fmtDay,
  statusLabel,
}: {
  days: DayDetail[];
  fmtDay: (d: string) => string;
  statusLabel: (s: AttendanceDayStatus) => string;
}) {
  return (
    <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
      {days.map(({ evalResult: d, record }) => (
        <li key={d.date} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-card px-2.5 py-2 text-xs">
          <div className="min-w-0">
            <span className="block font-medium text-foreground tabular-nums">{fmtDay(d.date)}</span>
            {record?.checkInAt ? (
              <span className="block text-[11px] text-muted-foreground tabular-nums">
                {formatIstTime(record.checkInAt)} – {formatIstTime(record.checkOutAt)}
                {d.workedMinutes > 0 ? ` · ${formatDurationMinutes(d.workedMinutes)}` : ""}
              </span>
            ) : d.holiday ? (
              <span className="block truncate text-[11px] text-muted-foreground">{d.holiday.name}</span>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
            <span className={STATUS_TEXT_CLASS[d.status]} title={d.holiday?.name}>
              {statusLabel(d.status)}
            </span>
            <span className="text-[11px] text-muted-foreground">
              {[
                d.late ? "Late" : null,
                d.earlyDeparture ? "Early out" : null,
                record?.corrected ? "Corrected" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

function parseClockMinutes(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/** Admin-only attendance policy editor: shift hours, thresholds, weekly offs, national & shop holidays. */
export function AttendancePolicyEditor({
  shared,
}: {
  shared?: { policy: AttendancePolicy; settings: BusinessSettingsDoc | null; loading: boolean };
} = {}) {
  const { t, locale } = useI18n();
  const live = useAttendancePolicy(!shared);
  const { settings, policy, loading } = shared ?? live;
  const save = useCommand("updateBusinessSettings", { success: t("common.saved") });
  const year = Number(toBusinessDateKey(new Date()).slice(0, 4));
  // Settings are changed rarely: closed by default so the attendance page stays short.
  const [open, setOpen] = useState(false);
  const [showNational, setShowNational] = useState(false);
  const [draft, setDraft] = useState<null | {
    shiftStart: string;
    shiftEnd: string;
    graceMinutes: string;
    earlyLeaveGraceMinutes: string;
    halfDayBelowHours: string;
    monthlyWorkingDays: string;
    weeklyOffDays: number[];
    includeNationalHolidays: boolean;
    workingOnHolidays: string[];
    extraHolidays: AttendanceHoliday[];
  }>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [holidayForm, setHolidayForm] = useState({ date: "", name: "" });
  const [editingHolidayDate, setEditingHolidayDate] = useState<string | null>(null);

  if (loading) return null;

  const a = settings?.attendance;
  const d = draft ?? {
    shiftStart: a?.shiftStart ?? "10:00",
    shiftEnd: a?.shiftEnd ?? "22:00",
    graceMinutes: String(policy.graceMinutes),
    earlyLeaveGraceMinutes: String(policy.earlyLeaveGraceMinutes),
    halfDayBelowHours: String(policy.halfDayBelowMinutes / 60),
    monthlyWorkingDays: String(policy.monthlyWorkingDays),
    weeklyOffDays: policy.weeklyOffDays,
    includeNationalHolidays: policy.includeNationalHolidays,
    workingOnHolidays: policy.workingOnHolidays,
    extraHolidays: policy.extraHolidays,
  };

  const set = (patch: Partial<typeof d>) => {
    setValidationError(null);
    setDraft({ ...d, ...patch });
  };

  const national = [...(INDIA_GAZETTED_HOLIDAYS[year] ?? []), ...(INDIA_GAZETTED_HOLIDAYS[year + 1] ?? [])];
  const fmt = (date: string) =>
    new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
      new Date(`${date}T00:00:00Z`),
    );

  const upsertShopHoliday = () => {
    const cleanDate = holidayForm.date.trim();
    const cleanName = holidayForm.name.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      setValidationError("Enter a valid date for the shop holiday.");
      return;
    }
    if (cleanName.length < 2) {
      setValidationError("Holiday name must be at least 2 characters.");
      return;
    }
    const filtered = d.extraHolidays.filter((h) => h.date !== cleanDate && h.date !== editingHolidayDate);
    set({
      extraHolidays: [...filtered, { date: cleanDate, name: cleanName }].sort((x, y) => x.date.localeCompare(y.date)),
    });
    setHolidayForm({ date: "", name: "" });
    setEditingHolidayDate(null);
  };

  const submit = () => {
    const startMin = parseClockMinutes(d.shiftStart);
    const endMin = parseClockMinutes(d.shiftEnd);
    const grace = Number(d.graceMinutes);
    const early = Number(d.earlyLeaveGraceMinutes);
    const halfDay = Number(d.halfDayBelowHours);
    const basis = Number(d.monthlyWorkingDays);

    if (startMin === null || endMin === null || endMin <= startMin) {
      setValidationError(`${t("attPolicy.shiftEnd")} must be later than ${t("attPolicy.shiftStart")}.`);
      return;
    }
    const shiftHours = (endMin - startMin) / 60;
    if (!Number.isFinite(grace) || grace < 0 || grace > 120) {
      setValidationError(`${t("attPolicy.grace")} must be between 0 and 120 minutes.`);
      return;
    }
    if (!Number.isFinite(early) || early < 0 || early > 240) {
      setValidationError(`${t("attPolicy.earlyGrace")} must be between 0 and 240 minutes.`);
      return;
    }
    if (!Number.isFinite(halfDay) || halfDay < 0.5 || halfDay >= shiftHours) {
      setValidationError(`${t("attPolicy.halfDay")} must be between 0.5 and less than the ${shiftHours.toFixed(1)}-hour shift.`);
      return;
    }
    if (!Number.isInteger(basis) || basis < 1 || basis > 31) {
      setValidationError(`${t("attPolicy.basis")} must be a whole number between 1 and 31.`);
      return;
    }
    if (d.weeklyOffDays.length >= 7) {
      setValidationError("At least one day of the week must remain a working day.");
      return;
    }

    setValidationError(null);
    void save
      .run({
        attendance: {
          shiftStart: d.shiftStart,
          shiftEnd: d.shiftEnd,
          graceMinutes: Math.round(grace),
          earlyLeaveGraceMinutes: Math.round(early),
          halfDayBelowHours: halfDay,
          monthlyWorkingDays: basis,
          weeklyOffDays: d.weeklyOffDays,
          includeNationalHolidays: d.includeNationalHolidays,
          workingOnHolidays: d.workingOnHolidays,
          extraHolidays: d.extraHolidays,
        },
      })
      .then((r) => {
        if (r.ok) {
          setDraft(null);
          setEditingHolidayDate(null);
          setHolidayForm({ date: "", name: "" });
        }
      });
  };

  return (
    <Card data-testid="attendance-policy">
      <CardHeader className="p-0">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 px-6 py-4 text-left" data-testid="attendance-policy-toggle">
          <CardTitle>{t("attPolicy.title")}</CardTitle>
          <ChevronDownIcon className={cn("size-5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
        </button>
      </CardHeader>
      {open ? (
      <CardContent className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label={t("attPolicy.shiftStart")}>
            <Input type="time" value={d.shiftStart} onChange={(e) => set({ shiftStart: e.target.value })} />
          </Field>
          <Field label={t("attPolicy.shiftEnd")}>
            <Input type="time" value={d.shiftEnd} onChange={(e) => set({ shiftEnd: e.target.value })} />
          </Field>
          <Field label={t("attPolicy.grace")}>
            <Input type="number" min={0} max={120} value={d.graceMinutes} onChange={(e) => set({ graceMinutes: e.target.value })} />
          </Field>
          <Field label={t("attPolicy.earlyGrace")}>
            <Input type="number" min={0} max={240} value={d.earlyLeaveGraceMinutes} onChange={(e) => set({ earlyLeaveGraceMinutes: e.target.value })} />
          </Field>
          <Field label={t("attPolicy.halfDay")}>
            <Input type="number" min={0.5} max={16} step={0.5} value={d.halfDayBelowHours} onChange={(e) => set({ halfDayBelowHours: e.target.value })} />
          </Field>
          <Field label={t("attPolicy.basis")}>
            <Input type="number" min={1} max={31} value={d.monthlyWorkingDays} onChange={(e) => set({ monthlyWorkingDays: e.target.value })} />
          </Field>
        </div>

        <div className="space-y-2 border-t border-border pt-4">
          <p className="text-sm font-medium text-foreground">{t("attPolicy.weeklyOff")}</p>
          <div className="flex flex-wrap gap-2">
            {[0, 1, 2, 3, 4, 5, 6].map((day) => {
              const on = d.weeklyOffDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set({ weeklyOffDays: on ? d.weeklyOffDays.filter((x) => x !== day) : [...d.weeklyOffDays, day] })}
                  className={cn(
                    "min-h-9 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                    on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-accent",
                  )}
                >
                  {t(`weekdaysLong.${day}` as TranslationKey)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3 border-t border-border pt-4">
          <label className="flex items-center justify-between gap-3 text-sm font-medium text-foreground">
            <span>{t("attPolicy.national")}</span>
            <Switch checked={d.includeNationalHolidays} onCheckedChange={(v) => set({ includeNationalHolidays: v })} />
          </label>
          {d.includeNationalHolidays ? (
            <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setShowNational((v) => !v)} aria-expanded={showNational}>
              {showNational ? "Hide holiday list" : `Show holiday list (${national.length})`}
            </button>
          ) : null}
          {d.includeNationalHolidays && showNational ? (
            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {national.map((h) => {
                const working = d.workingOnHolidays.includes(h.date);
                return (
                  <li key={h.date} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs">
                    <span className={cn("min-w-0 truncate", working && "text-muted-foreground line-through")}>
                      {fmt(h.date)} · {h.name}
                    </span>
                    <button
                      type="button"
                      className="shrink-0 font-medium text-primary hover:underline"
                      onClick={() =>
                        set({
                          workingOnHolidays: working ? d.workingOnHolidays.filter((x) => x !== h.date) : [...d.workingOnHolidays, h.date],
                        })
                      }
                    >
                      {working ? t("attPolicy.makeHoliday") : t("attPolicy.makeWorking")}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>

        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-foreground">{t("attPolicy.extra")}</p>
            {editingHolidayDate ? (
              <span className="text-xs text-muted-foreground">Editing holiday ({editingHolidayDate})</span>
            ) : null}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Input
              type="date"
              value={holidayForm.date}
              onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })}
              className="h-10 w-full sm:w-44"
              aria-label={t("fields.date")}
              data-testid="shop-holiday-date"
            />
            <Input
              value={holidayForm.name}
              onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })}
              placeholder={t("attPolicy.extraName")}
              className="h-10 w-full sm:w-60"
              data-testid="shop-holiday-name"
            />
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1 sm:flex-none"
                disabled={!holidayForm.date || holidayForm.name.trim().length < 2}
                onClick={upsertShopHoliday}
                data-testid="shop-holiday-submit"
              >
                {editingHolidayDate ? <PencilIcon /> : <PlusIcon />}
                {editingHolidayDate ? "Update holiday" : t("common.add")}
              </Button>
              {editingHolidayDate ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setEditingHolidayDate(null);
                    setHolidayForm({ date: "", name: "" });
                  }}
                >
                  <XIcon /> Cancel
                </Button>
              ) : null}
            </div>
          </div>

          {d.extraHolidays.length > 0 ? (
            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2" data-testid="shop-holidays-list">
              {d.extraHolidays.map((h) => (
                <li key={h.date} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs">
                  <span className="min-w-0 truncate">
                    {fmt(h.date)} · <span className="font-medium text-foreground">{h.name}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Edit ${h.name}`}
                      onClick={() => {
                        setEditingHolidayDate(h.date);
                        setHolidayForm({ date: h.date, name: h.name });
                      }}
                      className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    >
                      <PencilIcon className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${h.name}`}
                      onClick={() => {
                        set({ extraHolidays: d.extraHolidays.filter((x) => x.date !== h.date) });
                        if (editingHolidayDate === h.date) {
                          setEditingHolidayDate(null);
                          setHolidayForm({ date: "", name: "" });
                        }
                      }}
                      className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2Icon className="size-3.5" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">No shop-specific holidays configured.</p>
          )}
        </div>

        {validationError ? (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {validationError}
          </p>
        ) : null}

        <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            {draft ? "Unsaved changes ready." : "All policy settings are up to date."}
          </p>
          <Button
            onClick={submit}
            disabled={!draft || save.pending}
            className="w-full sm:w-auto"
            data-testid="save-attendance-policy"
          >
            {save.pending ? <Loader2Icon className="animate-spin" /> : null} {t("common.saveChanges")}
          </Button>
        </div>
      </CardContent>
      ) : null}
    </Card>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid grid-cols-1 gap-1.5 text-sm">
      <span className="font-medium text-foreground">{label}</span>
      {children}
    </label>
  );
}
