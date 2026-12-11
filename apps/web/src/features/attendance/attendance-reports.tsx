"use client";

import {
  dateKeysBetween,
  evaluateDay,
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
import { CalendarDaysIcon, DownloadIcon, Loader2Icon, PlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCommand } from "@/hooks/use-command";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDurationMinutes, istMinuteOfDay, toBusinessDateKey } from "@/lib/utils/format";

type View = "day" | "week" | "month";

const STATUS_TONE: Record<AttendanceDayStatus, BadgeTone> = {
  present: "success",
  half_day: "warning",
  absent: "danger",
  leave: "info",
  holiday: "accent",
  weekly_off: "outline",
  in_progress: "info",
  upcoming: "outline",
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

interface StaffRow {
  id: string;
  name: string;
  days: AttendanceDayResult[];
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
    const days = dates.map((date) => {
      const r = byKey.get(`${s.id}_${date}`);
      const rec = r
        ? {
            date,
            checkInMinute: istMinuteOfDay(r.checkInAt?.toDate()),
            checkOutMinute: istMinuteOfDay(r.checkOutAt?.toDate()),
            workedMinutes: r.workedMinutes ?? 0,
          }
        : null;
      return evaluateDay(date, rec, onApprovedLeave(date, mine), today, policy, currentMinute);
    });
    return {
      id: s.id,
      name: s.name,
      days,
      summary: summarizeDays(days, policy, view === "month" ? policy.monthlyWorkingDays : undefined),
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
 * Live attendance reports (day / week / month). Admin & attendance managers see every staff
 * member; staff see only themselves (enforced by Firestore rules too). Numbers come from the
 * same shared rules the server uses: Sundays and holidays excluded, 12-hour standard day,
 * monthly attendance against 26 working days.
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

  const [view, setView] = useState<View>("month");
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
  const staffList = useLiveCollection<StaffProfile>(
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
            .sort((a, b) => a.name.localeCompare(b.name)),
    [self, selfId, selfName, activeStaff],
  );

  const rows = useMemo(
    () => buildRows(people, activeRecords, activeLeaves, from, to, view, policy, today, currentMinute),
    [people, activeRecords, activeLeaves, from, to, view, policy, today, currentMinute],
  );

  const holidays = useMemo(() => holidaysBetween(from, to, policy), [from, to, policy]);
  const [open, setOpen] = useState<string | null>(null);

  const recordsLoading = useExternalRecords ? Boolean(externalRecordsLoading) : records.status === "loading";
  const staffLoading = self ? false : useExternalStaff ? Boolean(externalStaffLoading) : staffList.status === "loading";
  const loading = policyLoading || recordsLoading || staffLoading;
  const recordsError = useExternalRecords ? externalRecordsError : records.status === "error" ? records.error : undefined;

  const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
    new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

  const exportCsv = () => {
    const head = [
      "Staff",
      "From",
      "To",
      "Basis days",
      "Working days",
      "Present",
      "Half days",
      "Leave",
      "Absent",
      "Late",
      "Early departures",
      "Worked hours",
      "Expected hours",
      "Overtime hours",
      "Payable days",
      "Attendance %",
    ];
    const lines = rows.map((r) => [
      r.name,
      from,
      to,
      r.summary.basisDays,
      r.summary.calendarWorkingDays,
      r.summary.present,
      r.summary.halfDays,
      r.summary.leave,
      r.summary.absent,
      r.summary.late,
      r.summary.earlyDepartures,
      (r.summary.workedMinutes / 60).toFixed(1),
      (r.summary.expectedMinutes / 60).toFixed(1),
      (r.summary.overtimeMinutes / 60).toFixed(1),
      r.summary.payableDays,
      r.summary.attendancePercent,
    ]);
    const csv = [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-${from}-to-${to}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <Card data-testid="attendance-reports">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            {t("attReport.title")} <span className="live-dot" aria-hidden="true" />
          </CardTitle>
          <CardDescription>
            {t("attReport.policyLine", {
              start: fmtClock(policy.shiftStartMin),
              end: fmtClock(policy.shiftEndMin),
              hours: String(Math.round(policy.standardMinutes / 6) / 10),
              basis: String(policy.monthlyWorkingDays),
            })}
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={view} onValueChange={(v) => setView(v as View)}>
            <TabsList>
              <TabsTrigger value="day">{t("attReport.day")}</TabsTrigger>
              <TabsTrigger value="week">{t("attReport.week")}</TabsTrigger>
              <TabsTrigger value="month">{t("attReport.month")}</TabsTrigger>
            </TabsList>
          </Tabs>
          {view === "month" ? (
            <Input type="month" value={anchor.slice(0, 7)} onChange={(e) => e.target.value && setAnchor(`${e.target.value}-01`)} className="w-40" aria-label={t("attReport.month")} />
          ) : (
            <Input type="date" value={anchor} onChange={(e) => e.target.value && setAnchor(e.target.value)} className="w-44" aria-label={t("fields.date")} />
          )}
          {!self && rows.length ? (
            <Button variant="outline" size="sm" onClick={exportCsv} className="press-effect">
              <DownloadIcon /> CSV
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">
          {fmtDay(from, { day: "numeric", month: "short", year: "numeric" })} – {fmtDay(to, { day: "numeric", month: "short", year: "numeric" })}
          {holidays.length ? (
            <>
              {" "}
              · {t("attReport.holidaysInRange")}: {holidays.map((h) => `${fmtDay(h.date, { day: "numeric", month: "short" })} ${h.name}`).join(", ")}
            </>
          ) : null}
        </p>
        {recordsError ? (
          <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
            {t("attendance.loadFailed")}
          </p>
        ) : loading ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2Icon className="size-4 animate-spin" /> {t("common.loading")}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState size="compact" icon={CalendarDaysIcon} title={t("attendance.none")} />
        ) : (
          <div className="stagger-children space-y-2.5">
            {rows.map((r) => (
              <div key={r.id} className="rounded-xl border border-border bg-card">
                <button
                  type="button"
                  className="flex w-full flex-wrap items-center gap-3 px-3.5 py-3 text-left"
                  onClick={() => setOpen(open === r.id ? null : r.id)}
                  aria-expanded={open === r.id || view === "day" || self}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{r.name}</span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {t("attReport.worked")} {formatDurationMinutes(r.summary.workedMinutes)} / {formatDurationMinutes(r.summary.expectedMinutes)}
                      {r.summary.overtimeMinutes ? ` · ${t("attReport.overtime")} ${formatDurationMinutes(r.summary.overtimeMinutes)}` : ""}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1">
                    <Badge tone="success">{t("attReport.present")} {r.summary.present}</Badge>
                    {r.summary.halfDays ? <Badge tone="warning">{t("attReport.half_day")} {r.summary.halfDays}</Badge> : null}
                    {r.summary.leave ? <Badge tone="info">{t("attReport.leave")} {r.summary.leave}</Badge> : null}
                    {r.summary.absent ? <Badge tone="danger">{t("attReport.absent")} {r.summary.absent}</Badge> : null}
                    {r.summary.late ? <Badge tone="warning">{t("attReport.late")} {r.summary.late}</Badge> : null}
                    {r.summary.earlyDepartures ? <Badge tone="warning">{t("attReport.early")} {r.summary.earlyDepartures}</Badge> : null}
                  </span>
                  {view !== "day" ? (
                    <span className="w-full text-right text-sm font-semibold tabular-nums sm:w-auto" title={t("attReport.percentHint")}>
                      {r.summary.payableDays}/{r.summary.basisDays} · {r.summary.attendancePercent}%
                    </span>
                  ) : null}
                </button>
                {open === r.id || view === "day" || self ? (
                  <ul className="grid gap-1.5 border-t border-border p-3 sm:grid-cols-2 lg:grid-cols-3">
                    {r.days.map((d) => (
                      <li key={d.date} className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5 text-xs">
                        <span className="tabular-nums">{fmtDay(d.date)}</span>
                        <span className="flex items-center gap-1">
                          {d.workedMinutes > 0 ? <span className="text-muted-foreground tabular-nums">{formatDurationMinutes(d.workedMinutes)}</span> : null}
                          {d.late ? <Badge tone="warning">{t("attReport.late")}</Badge> : null}
                          {d.earlyDeparture ? <Badge tone="warning">{t("attReport.early")}</Badge> : null}
                          <Badge tone={STATUS_TONE[d.status]} title={d.holiday?.name}>{t(`attReport.${d.status}` as TranslationKey)}</Badge>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function fmtClock(min: number) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

function parseClockMinutes(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/** Admin: working hours, half-day rule, monthly basis, weekly off and holidays (India + shop). */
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
  const [newHoliday, setNewHoliday] = useState({ date: "", name: "" });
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
    if (!Number.isFinite(grace) || grace < 0 || grace > 120) {
      setValidationError(`${t("attPolicy.grace")} must be between 0 and 120.`);
      return;
    }
    if (!Number.isFinite(early) || early < 0 || early > 240) {
      setValidationError(`${t("attPolicy.earlyGrace")} must be between 0 and 240.`);
      return;
    }
    if (!Number.isFinite(halfDay) || halfDay < 0.5 || halfDay > 16) {
      setValidationError(`${t("attPolicy.halfDay")} must be between 0.5 and 16.`);
      return;
    }
    if (!Number.isInteger(basis) || basis < 1 || basis > 31) {
      setValidationError(`${t("attPolicy.basis")} must be a whole number between 1 and 31.`);
      return;
    }

    setValidationError(null);
    void save
      .run({
        attendance: {
          shiftStart: d.shiftStart,
          shiftEnd: d.shiftEnd,
          graceMinutes: grace,
          earlyLeaveGraceMinutes: early,
          halfDayBelowHours: halfDay,
          monthlyWorkingDays: basis,
          weeklyOffDays: d.weeklyOffDays,
          includeNationalHolidays: d.includeNationalHolidays,
          workingOnHolidays: d.workingOnHolidays,
          extraHolidays: d.extraHolidays,
        },
      })
      .then((r) => r.ok && setDraft(null));
  };

  return (
    <Card data-testid="attendance-policy">
      <CardHeader>
        <div>
          <CardTitle>{t("attPolicy.title")}</CardTitle>
          <CardDescription>{t("attPolicy.hint")}</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t("attPolicy.shiftStart")}><Input type="time" value={d.shiftStart} onChange={(e) => set({ shiftStart: e.target.value })} /></Field>
          <Field label={t("attPolicy.shiftEnd")}><Input type="time" value={d.shiftEnd} onChange={(e) => set({ shiftEnd: e.target.value })} /></Field>
          <Field label={t("attPolicy.grace")}><Input type="number" min={0} max={120} value={d.graceMinutes} onChange={(e) => set({ graceMinutes: e.target.value })} /></Field>
          <Field label={t("attPolicy.earlyGrace")}><Input type="number" min={0} max={240} value={d.earlyLeaveGraceMinutes} onChange={(e) => set({ earlyLeaveGraceMinutes: e.target.value })} /></Field>
          <Field label={t("attPolicy.halfDay")}><Input type="number" min={0.5} max={16} step={0.5} value={d.halfDayBelowHours} onChange={(e) => set({ halfDayBelowHours: e.target.value })} /></Field>
          <Field label={t("attPolicy.basis")}><Input type="number" min={1} max={31} value={d.monthlyWorkingDays} onChange={(e) => set({ monthlyWorkingDays: e.target.value })} /></Field>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium">{t("attPolicy.weeklyOff")}</p>
          <div className="flex flex-wrap gap-2">
            {[0, 1, 2, 3, 4, 5, 6].map((day) => {
              const on = d.weeklyOffDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set({ weeklyOffDays: on ? d.weeklyOffDays.filter((x) => x !== day) : [...d.weeklyOffDays, day] })}
                  className={`press-effect rounded-full border px-3 py-1.5 text-xs font-medium ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
                >
                  {t(`weekdaysLong.${day}` as TranslationKey)}
                </button>
              );
            })}
          </div>
        </div>
        <div className="space-y-2">
          <label className="flex items-center justify-between gap-3 text-sm font-medium">
            {t("attPolicy.national")}
            <Switch checked={d.includeNationalHolidays} onCheckedChange={(v) => set({ includeNationalHolidays: v })} />
          </label>
          {d.includeNationalHolidays ? (
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {national.map((h) => {
                const working = d.workingOnHolidays.includes(h.date);
                return (
                  <li key={h.date} className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5 text-xs">
                    <span className={working ? "text-muted-foreground line-through" : ""}>{fmt(h.date)} · {h.name}</span>
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={() => set({ workingOnHolidays: working ? d.workingOnHolidays.filter((x) => x !== h.date) : [...d.workingOnHolidays, h.date] })}
                    >
                      {working ? t("attPolicy.makeHoliday") : t("attPolicy.makeWorking")}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("attPolicy.extra")}</p>
          <div className="flex flex-wrap gap-2">
            <Input type="date" value={newHoliday.date} onChange={(e) => setNewHoliday({ ...newHoliday, date: e.target.value })} className="w-44" aria-label={t("fields.date")} />
            <Input value={newHoliday.name} onChange={(e) => setNewHoliday({ ...newHoliday, name: e.target.value })} placeholder={t("attPolicy.extraName")} className="w-56" />
            <Button
              type="button"
              variant="outline"
              disabled={!newHoliday.date || newHoliday.name.trim().length < 2}
              onClick={() => {
                set({
                  extraHolidays: [...d.extraHolidays.filter((h) => h.date !== newHoliday.date), { date: newHoliday.date, name: newHoliday.name.trim() }].sort((x, y) =>
                    x.date.localeCompare(y.date),
                  ),
                });
                setNewHoliday({ date: "", name: "" });
              }}
            >
              <PlusIcon /> {t("common.add")}
            </Button>
          </div>
          {d.extraHolidays.length ? (
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {d.extraHolidays.map((h) => (
                <li key={h.date} className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5 text-xs">
                  <span>{fmt(h.date)} · {h.name}</span>
                  <button
                    type="button"
                    aria-label={t("common.remove")}
                    onClick={() => set({ extraHolidays: d.extraHolidays.filter((x) => x.date !== h.date) })}
                    className="rounded p-1 hover:bg-accent"
                  >
                    <Trash2Icon className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {validationError ? (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {validationError}
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button onClick={submit} disabled={!draft || save.pending} className="press-effect">
            {save.pending ? <Loader2Icon className="animate-spin" /> : null} {t("common.saveChanges")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}
