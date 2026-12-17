import type { AttendanceHoliday, AttendancePolicySettings } from "@lsc/shared-types";

/**
 * Attendance calendar and calculations — one implementation shared by the server (reports,
 * commands) and the admin/staff screens (live views), so every number matches everywhere.
 *
 * Rules:
 * - Working day = not a weekly off (Sunday by default), not a holiday.
 * - Holidays = India's central-government gazetted holidays (DoPT list; toggleable, individual
 *   dates can be marked as working) + the shop's own holidays.
 * - Standard day = shiftStart → shiftEnd (10:00–22:00 = 12 h by default).
 * - Day status: present / half day (worked < halfDayBelowHours) / leave (approved) / absent
 *   (working day passed with no check-in and no leave) / holiday / weekly off / in progress / upcoming.
 * - Monthly attendance % = (present + ½ × half days + approved leave) ÷ monthlyWorkingDays (26).
 */

/**
 * Central-government gazetted holidays (DoPT O.M. F.No.12/2/2023-JCA dated 03.07.2025 for 2026 and
 * 16.07.2026 for 2027). Moon-dependent dates (Id, Muharram, Milad-un-Nabi) are as notified and may
 * shift by a day; admins can adjust under Settings → Attendance.
 */
export const INDIA_GAZETTED_HOLIDAYS: Record<number, AttendanceHoliday[]> = {
  2026: [
    { date: "2026-01-26", name: "Republic Day" },
    { date: "2026-03-04", name: "Holi" },
    { date: "2026-03-21", name: "Id-ul-Fitr" },
    { date: "2026-03-26", name: "Ram Navami" },
    { date: "2026-03-31", name: "Mahavir Jayanti" },
    { date: "2026-04-03", name: "Good Friday" },
    { date: "2026-05-01", name: "Buddha Purnima" },
    { date: "2026-05-27", name: "Id-ul-Zuha (Bakrid)" },
    { date: "2026-06-26", name: "Muharram" },
    { date: "2026-08-15", name: "Independence Day" },
    { date: "2026-08-26", name: "Milad-un-Nabi (Id-e-Milad)" },
    { date: "2026-09-04", name: "Janmashtami" },
    { date: "2026-10-02", name: "Mahatma Gandhi Jayanti" },
    { date: "2026-10-20", name: "Dussehra" },
    { date: "2026-11-08", name: "Diwali (Deepavali)" },
    { date: "2026-11-24", name: "Guru Nanak Jayanti" },
    { date: "2026-12-25", name: "Christmas Day" },
  ],
  2027: [
    { date: "2027-01-26", name: "Republic Day" },
    { date: "2027-03-10", name: "Id-ul-Fitr" },
    { date: "2027-03-23", name: "Holi" },
    { date: "2027-03-26", name: "Good Friday" },
    { date: "2027-04-15", name: "Ram Navami" },
    { date: "2027-04-19", name: "Mahavir Jayanti" },
    { date: "2027-05-17", name: "Id-ul-Zuha (Bakrid)" },
    { date: "2027-05-20", name: "Buddha Purnima" },
    { date: "2027-06-16", name: "Muharram" },
    { date: "2027-08-15", name: "Independence Day" },
    { date: "2027-08-25", name: "Janmashtami" },
    { date: "2027-10-02", name: "Mahatma Gandhi Jayanti" },
    { date: "2027-10-09", name: "Dussehra" },
    { date: "2027-10-29", name: "Diwali (Deepavali)" },
    { date: "2027-11-14", name: "Guru Nanak Jayanti" },
    { date: "2027-12-25", name: "Christmas Day" },
  ],
};

/** The three national holidays are fixed every year, even before a year's DoPT list exists. */
const FIXED_NATIONAL = [
  { md: "01-26", name: "Republic Day" },
  { md: "08-15", name: "Independence Day" },
  { md: "10-02", name: "Mahatma Gandhi Jayanti" },
];

export interface AttendancePolicy {
  shiftStartMin: number;
  shiftEndMin: number;
  standardMinutes: number;
  graceMinutes: number;
  earlyLeaveGraceMinutes: number;
  halfDayBelowMinutes: number;
  monthlyWorkingDays: number;
  weeklyOffDays: number[];
  includeNationalHolidays: boolean;
  workingOnHolidays: string[];
  extraHolidays: AttendanceHoliday[];
  /** Days the shop is closed for booking (Settings → Holidays) are also non-working days. */
  shopHolidays: string[];
}

const clock = (hhmm: string | undefined, fallback: number) => {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return fallback;
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const intIn = (v: unknown, min: number, max: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : fallback);

/** Normalise stored settings (any missing/invalid value falls back to the documented default). */
export function resolveAttendancePolicy(s: Partial<AttendancePolicySettings> | undefined, shopHolidays: string[] = []): AttendancePolicy {
  const shiftStartMin = clock(s?.shiftStart, 10 * 60);
  let shiftEndMin = clock(s?.shiftEnd, 22 * 60);
  if (shiftEndMin <= shiftStartMin) shiftEndMin = Math.min(24 * 60, shiftStartMin + 12 * 60);
  const standardMinutes = shiftEndMin - shiftStartMin;
  const halfDayHours = typeof s?.halfDayBelowHours === "number" && s.halfDayBelowHours > 0 && s.halfDayBelowHours * 60 <= standardMinutes ? s.halfDayBelowHours : standardMinutes / 120;
  return {
    shiftStartMin,
    shiftEndMin,
    standardMinutes,
    graceMinutes: intIn(s?.graceMinutes, 0, 180, 15),
    earlyLeaveGraceMinutes: intIn(s?.earlyLeaveGraceMinutes, 0, 240, 15),
    halfDayBelowMinutes: Math.round(halfDayHours * 60),
    monthlyWorkingDays: intIn(s?.monthlyWorkingDays, 1, 31, 26),
    weeklyOffDays: Array.isArray(s?.weeklyOffDays) ? [...new Set(s.weeklyOffDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))] : [0],
    includeNationalHolidays: s?.includeNationalHolidays !== false,
    workingOnHolidays: Array.isArray(s?.workingOnHolidays) ? s.workingOnHolidays.filter(isDateKey) : [],
    extraHolidays: Array.isArray(s?.extraHolidays) ? s.extraHolidays.filter((h) => h && isDateKey(h.date) && typeof h.name === "string") : [],
    shopHolidays: shopHolidays.filter(isDateKey),
  };
}

export function isDateKey(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

/** Day of week (0 = Sunday) for a YYYY-MM-DD calendar date, independent of time zone. */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
}

export function dateKeysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

/** Monday-to-Sunday week containing `date`. */
export function weekRange(date: string): { from: string; to: string } {
  const offset = (weekdayOf(date) + 6) % 7;
  const from = addDays(date, -offset);
  return { from, to: addDays(from, 6) };
}

/** Holidays that apply on `date` (national + shop), or null. */
export function holidayOn(date: string, policy: AttendancePolicy): AttendanceHoliday | null {
  const extra = policy.extraHolidays.find((h) => h.date === date);
  if (extra) return extra;
  if (policy.shopHolidays.includes(date)) return { date, name: "Shop holiday" };
  if (policy.includeNationalHolidays && !policy.workingOnHolidays.includes(date)) {
    const year = Number(date.slice(0, 4));
    const listed = INDIA_GAZETTED_HOLIDAYS[year]?.find((h) => h.date === date);
    if (listed) return listed;
    const fixed = FIXED_NATIONAL.find((f) => date.endsWith(f.md));
    if (fixed) return { date, name: fixed.name };
  }
  return null;
}

/** Every holiday in a date range (for calendars and settings screens). */
export function holidaysBetween(from: string, to: string, policy: AttendancePolicy): AttendanceHoliday[] {
  return dateKeysBetween(from, to)
    .map((d) => holidayOn(d, policy))
    .filter((h): h is AttendanceHoliday => !!h);
}

/**
 * Check-in closes at 11:00 AM IST on working days. Staff who haven't checked in by then are marked
 * absent automatically; a late arrival needs a request that the admin approves.
 */
export const CHECK_IN_CUTOFF = "11:00";
export const CHECK_IN_CUTOFF_MIN = 11 * 60;

export function isWorkingDay(date: string, policy: AttendancePolicy): boolean {
  return !policy.weeklyOffDays.includes(weekdayOf(date)) && !holidayOn(date, policy);
}

export type AttendanceDayStatus = "present" | "half_day" | "absent" | "leave" | "holiday" | "weekly_off" | "in_progress" | "upcoming" | "needs_review";

export interface AttendanceRecordLike {
  date: string;
  /** Minutes after midnight IST, or null. */
  checkInMinute: number | null;
  checkOutMinute: number | null;
  workedMinutes: number;
  /** Optional explicit admin status override (takes precedence over threshold inference). */
  statusOverride?: "present" | "half_day" | "absent" | null;
  /**
   * True when the only check-in is the automatic 11:00 record (the person never checked in and no
   * admin confirmed it). Such a past day is "needs review" with no pay credit — it is never counted
   * as present on its own, because the person may not have come to work at all.
   */
  autoUnconfirmed?: boolean;
}

export interface AttendanceDayResult {
  date: string;
  status: AttendanceDayStatus;
  working: boolean;
  holiday: AttendanceHoliday | null;
  late: boolean;
  lateMinutes: number;
  earlyDeparture: boolean;
  earlyMinutes: number;
  workedMinutes: number;
  overtimeMinutes: number;
  /** Payable fraction of a day (1, 0.5 or 0). */
  credit: number;
}

/** Format minutes since midnight as 12-hour clock, e.g. 600 -> "10:00 AM", 1320 -> "10:00 PM". */
export function formatClock12(minutes: number): string {
  const clamped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

/**
 * Status of one staff member on one day. `today` decides whether a missing check-in is already
 * an absence (past days) or still possible (today/future). Optional `currentMinute` (IST minutes
 * since midnight) computes live elapsed hours while today's session is still in progress.
 */
export function evaluateDay(
  date: string,
  record: AttendanceRecordLike | null,
  onLeave: boolean,
  today: string,
  policy: AttendancePolicy,
  currentMinute?: number,
): AttendanceDayResult {
  const holiday = holidayOn(date, policy);
  const weeklyOff = policy.weeklyOffDays.includes(weekdayOf(date));
  const working = !holiday && !weeklyOff;
  const base = { date, working, holiday, late: false, lateMinutes: 0, earlyDeparture: false, earlyMinutes: 0, workedMinutes: 0, overtimeMinutes: 0, credit: 0 };

  if (record?.statusOverride === "absent") {
    if (!working) return { ...base, status: holiday ? "holiday" : "weekly_off" };
    return { ...base, status: "absent", credit: 0 };
  }

  if (record?.autoUnconfirmed && !record.statusOverride && record.checkInMinute !== null && date < today) {
    if (!working) return { ...base, status: holiday ? "holiday" : "weekly_off" };
    return { ...base, status: "needs_review", credit: 0 };
  }

  if (record && record.checkInMinute !== null) {
    const closed = record.checkOutMinute !== null;
    const rawWorked = Math.max(0, record.workedMinutes);
    const lateMinutes = Math.max(0, record.checkInMinute - policy.shiftStartMin);
    const late = lateMinutes > policy.graceMinutes;

    if (!closed && date >= today && !record.statusOverride) {
      const liveWorked =
        date === today && typeof currentMinute === "number" && Number.isFinite(currentMinute)
          ? Math.max(rawWorked, Math.max(0, currentMinute - record.checkInMinute))
          : rawWorked;
      return {
        ...base,
        status: "in_progress",
        late,
        lateMinutes: late ? lateMinutes : 0,
        workedMinutes: liveWorked,
        overtimeMinutes: Math.max(0, liveWorked - policy.standardMinutes),
        credit: 0,
      };
    }

    // Derive worked duration directly from actual check-in and check-out times whenever both exist;
    // for an unclosed past shift, fall back to shift end (matching autoCloseAttendance) so missed
    // cron runs don't report 0h 00m half day.
    const effectiveOut = closed ? record.checkOutMinute! : Math.max(record.checkInMinute, policy.shiftEndMin);
    const worked = closed
      ? Math.max(0, record.checkOutMinute! - record.checkInMinute)
      : rawWorked > 0
        ? rawWorked
        : Math.max(0, effectiveOut - record.checkInMinute);
    const earlyMinutes = closed ? Math.max(0, policy.shiftEndMin - record.checkOutMinute!) : 0;
    const earlyDeparture = closed && earlyMinutes > policy.earlyLeaveGraceMinutes;
    const overtimeMinutes = Math.max(0, worked - policy.standardMinutes);
    const half =
      record.statusOverride === "half_day"
        ? true
        : record.statusOverride === "present"
          ? false
          : worked < policy.halfDayBelowMinutes;
    return {
      ...base,
      status: half ? "half_day" : "present",
      late,
      lateMinutes: late ? lateMinutes : 0,
      earlyDeparture,
      earlyMinutes: earlyDeparture ? earlyMinutes : 0,
      workedMinutes: worked,
      overtimeMinutes,
      // Work on a holiday/weekly off is recorded (hours, overtime) but is not extra attendance credit.
      credit: working ? (half ? 0.5 : 1) : 0,
    };
  }
  if (!working) return { ...base, status: holiday ? "holiday" : "weekly_off" };
  if (onLeave) return { ...base, status: "leave", credit: 1 };
  if (date >= today) return { ...base, status: "upcoming" };
  return { ...base, status: "absent" };
}

export interface AttendanceSummary {
  from: string;
  to: string;
  calendarWorkingDays: number;
  elapsedWorkingDays: number;
  basisDays: number;
  present: number;
  halfDays: number;
  leave: number;
  absent: number;
  holidays: number;
  weeklyOffs: number;
  /** Past days with only an automatic check-in, waiting for the admin to confirm or mark absent. */
  needsReview: number;
  late: number;
  earlyDepartures: number;
  workedMinutes: number;
  expectedMinutes: number;
  overtimeMinutes: number;
  /** present + ½ half days + leave. */
  payableDays: number;
  /** payableDays ÷ basis (26 for a month), capped at 100. */
  attendancePercent: number;
}

/** Summarise a range of evaluated days. `basisDays` = 26 for monthly reports, else working days. */
export function summarizeDays(days: AttendanceDayResult[], policy: AttendancePolicy, basisDays?: number): AttendanceSummary {
  const sum: AttendanceSummary = {
    from: days[0]?.date ?? "",
    to: days[days.length - 1]?.date ?? "",
    calendarWorkingDays: 0,
    elapsedWorkingDays: 0,
    basisDays: 0,
    present: 0,
    halfDays: 0,
    leave: 0,
    absent: 0,
    holidays: 0,
    weeklyOffs: 0,
    needsReview: 0,
    late: 0,
    earlyDepartures: 0,
    workedMinutes: 0,
    expectedMinutes: 0,
    overtimeMinutes: 0,
    payableDays: 0,
    attendancePercent: 0,
  };
  for (const d of days) {
    if (d.working) sum.calendarWorkingDays++;
    if (d.working && d.status !== "upcoming" && d.status !== "in_progress") sum.elapsedWorkingDays++;
    if (d.status === "present") sum.present++;
    if (d.status === "half_day") sum.halfDays++;
    if (d.status === "leave") sum.leave++;
    if (d.status === "absent") sum.absent++;
    if (d.status === "holiday") sum.holidays++;
    if (d.status === "weekly_off") sum.weeklyOffs++;
    if (d.status === "needs_review") sum.needsReview++;
    if (d.late) sum.late++;
    if (d.earlyDeparture) sum.earlyDepartures++;
    sum.workedMinutes += d.workedMinutes;
    sum.overtimeMinutes += d.overtimeMinutes;
    sum.payableDays += d.credit;
  }
  sum.basisDays = basisDays ?? sum.calendarWorkingDays;
  sum.expectedMinutes = sum.elapsedWorkingDays * policy.standardMinutes;
  sum.attendancePercent = sum.basisDays ? Math.min(100, Math.round((sum.payableDays / sum.basisDays) * 1000) / 10) : 0;
  return sum;
}

/** Approved leave covers `date` (inclusive ranges). */
export function onApprovedLeave(date: string, leaves: { from: string; to: string; status: string }[]): boolean {
  return leaves.some((l) => l.status === "approved" && l.from <= date && l.to >= date);
}
