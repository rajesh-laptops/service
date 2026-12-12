import { describe, expect, it } from "vitest";
import { dateKeysBetween, evaluateDay, formatClock12, holidayOn, isWorkingDay, monthRange, resolveAttendancePolicy, summarizeDays, weekRange, weekdayOf } from "@lsc/business-rules";
import { mediaObjectPath } from "@lsc/validation";
import { formatDurationMinutes, formatIstHHMM, formatPhone } from "@/lib/utils/format";

const policy = resolveAttendancePolicy(undefined);
const rec = (date: string, inAt: string, outAt: string | null) => {
  const m = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const checkInMinute = m(inAt);
  const checkOutMinute = outAt ? m(outAt) : null;
  return { date, checkInMinute, checkOutMinute, workedMinutes: checkOutMinute === null ? 0 : checkOutMinute - checkInMinute };
};

describe("attendance policy", () => {
  it("defaults: 12-hour day 10:00–22:00, Sunday off, 26-day month, national holidays on", () => {
    expect(policy.standardMinutes).toBe(720);
    expect(policy.weeklyOffDays).toEqual([0]);
    expect(policy.monthlyWorkingDays).toBe(26);
    expect(policy.includeNationalHolidays).toBe(true);
    expect(policy.halfDayBelowMinutes).toBe(360);
  });

  it("excludes Sundays and gazetted holidays from working days", () => {
    expect(weekdayOf("2026-12-06")).toBe(0);
    expect(isWorkingDay("2026-12-06", policy)).toBe(false); // Sunday
    expect(holidayOn("2026-12-25", policy)?.name).toBe("Christmas Day");
    expect(isWorkingDay("2026-12-25", policy)).toBe(false);
    expect(isWorkingDay("2026-12-07", policy)).toBe(true);
    expect(holidayOn("2028-08-15", policy)?.name).toBe("Independence Day"); // fixed national days every year
    const custom = resolveAttendancePolicy({ shiftStart: "10:00", graceMinutes: 15, workingOnHolidays: ["2026-12-25"], extraHolidays: [{ date: "2026-12-31", name: "Year end" }] });
    expect(isWorkingDay("2026-12-25", custom)).toBe(true);
    expect(isWorkingDay("2026-12-31", custom)).toBe(false);
  });

  it("classifies present, half day, late, early departure, leave, absent, holiday", () => {
    const today = "2026-12-20";
    expect(evaluateDay("2026-12-07", rec("2026-12-07", "10:05", "22:00"), false, today, policy)).toMatchObject({ status: "present", late: false, earlyDeparture: false, credit: 1 });
    expect(evaluateDay("2026-12-08", rec("2026-12-08", "10:40", "21:00"), false, today, policy)).toMatchObject({ status: "present", late: true, lateMinutes: 40, earlyDeparture: true, earlyMinutes: 60 });
    expect(evaluateDay("2026-12-09", rec("2026-12-09", "10:00", "14:00"), false, today, policy)).toMatchObject({ status: "half_day", credit: 0.5 });
    expect(evaluateDay("2026-12-10", null, true, today, policy)).toMatchObject({ status: "leave", credit: 1 });
    expect(evaluateDay("2026-12-11", null, false, today, policy)).toMatchObject({ status: "absent", credit: 0 });
    expect(evaluateDay("2026-12-13", null, false, today, policy)).toMatchObject({ status: "weekly_off" });
    expect(evaluateDay("2026-12-25", null, false, "2026-12-30", policy)).toMatchObject({ status: "holiday" });
    expect(evaluateDay("2026-12-21", null, false, today, policy)).toMatchObject({ status: "upcoming" });
    // Working on a Sunday is recorded (hours) but earns no extra attendance credit.
    expect(evaluateDay("2026-12-20", rec("2026-12-20", "10:00", "20:00"), false, "2026-12-21", policy)).toMatchObject({ status: "present", working: false, credit: 0, workedMinutes: 600 });
    expect(evaluateDay("2026-12-19", rec("2026-12-19", "10:00", null), false, "2026-12-19", policy).status).toBe("in_progress");
  });

  it("computes live elapsed worked minutes for in-progress shifts and estimates unclosed past shifts at shift end", () => {
    const live = evaluateDay("2026-12-19", rec("2026-12-19", "10:00", null), false, "2026-12-19", policy, 14 * 60 + 30);
    expect(live).toMatchObject({ status: "in_progress", workedMinutes: 270, overtimeMinutes: 0 });

    // Past day never closed by cron still counts against shift end instead of 0h half_day.
    const unclosedPast = evaluateDay("2026-12-18", rec("2026-12-18", "10:10", null), false, "2026-12-19", policy);
    expect(unclosedPast).toMatchObject({ status: "present", workedMinutes: 710, credit: 1 });
  });

  it("formats 12-hour shift clocks, midnight IST HH:MM, durations, and null-safe phone numbers", () => {
    expect(formatClock12(0)).toBe("12:00 AM");
    expect(formatClock12(600)).toBe("10:00 AM");
    expect(formatClock12(720)).toBe("12:00 PM");
    expect(formatClock12(1320)).toBe("10:00 PM");

    // 2026-12-18T18:30:00Z is 2026-12-19 00:00:00 IST — must be "00:00", never "24:00".
    expect(formatIstHHMM(new Date("2026-12-18T18:30:00Z"))).toBe("00:00");
    expect(formatDurationMinutes(125)).toBe("2h 05m");
    expect(formatPhone(null)).toBe("—");
    expect(formatPhone(undefined)).toBe("—");
    expect(formatPhone("")).toBe("—");
    expect(formatPhone("+919876543210")).toBe("+91 98765 43210");
  });

  it("extracts attendance photo object paths from both /api/media and URL-encoded Firebase Storage URLs", () => {
    expect(mediaObjectPath("/api/media/attendance/u1/2026-12-19/photo.jpg?v=1")).toBe("/api/media/attendance/u1/2026-12-19/photo.jpg");
    expect(
      mediaObjectPath("https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/attendance%2Fu1%2F2026-12-19%2Fphoto.jpg?alt=media&token=abc"),
    ).toBe("attendance/u1/2026-12-19/photo.jpg");
  });

  it("monthly attendance is payable days over 26, Sundays/holidays excluded", () => {
    const { from, to } = monthRange("2026-12");
    expect([from, to]).toEqual(["2026-12-01", "2026-12-31"]);
    const days = dateKeysBetween(from, to).map((d) => (isWorkingDay(d, policy) ? evaluateDay(d, rec(d, "10:00", "22:00"), false, "2027-01-05", policy) : evaluateDay(d, null, false, "2027-01-05", policy)));
    const s = summarizeDays(days, policy, policy.monthlyWorkingDays);
    // December 2026: 31 days − 4 Sundays − Christmas = 26 working days.
    expect(s.calendarWorkingDays).toBe(26);
    expect(s.weeklyOffs).toBe(4);
    expect(s.holidays).toBe(1);
    expect(s.present).toBe(26);
    expect(s.payableDays).toBe(26);
    expect(s.attendancePercent).toBe(100);
    expect(s.workedMinutes).toBe(26 * 720);
    expect(s.expectedMinutes).toBe(26 * 720);
  });

  it("week runs Monday to Sunday", () => {
    expect(weekRange("2026-12-09")).toEqual({ from: "2026-12-07", to: "2026-12-13" });
  });

  it("honors admin status overrides (absent, half_day, present) without corrupting holiday or weekly-off rules", () => {
    const today = "2026-12-20";
    // Admin marks absent on a working day even if a check-in existed originally
    expect(
      evaluateDay(
        "2026-12-07",
        { ...rec("2026-12-07", "10:00", "18:00"), statusOverride: "absent" },
        false,
        today,
        policy,
      ),
    ).toMatchObject({ status: "absent", workedMinutes: 0, overtimeMinutes: 0, credit: 0 });

    // Admin overrides a 7-hour shift to half_day
    expect(
      evaluateDay(
        "2026-12-08",
        { ...rec("2026-12-08", "10:00", "17:00"), statusOverride: "half_day" },
        false,
        today,
        policy,
      ),
    ).toMatchObject({ status: "half_day", workedMinutes: 420, credit: 0.5 });

    // Admin overrides a 4-hour shift to full present
    expect(
      evaluateDay(
        "2026-12-09",
        { ...rec("2026-12-09", "10:00", "14:00"), statusOverride: "present" },
        false,
        today,
        policy,
      ),
    ).toMatchObject({ status: "present", workedMinutes: 240, credit: 1 });

    // Absent override on a Sunday still respects weekly_off
    expect(
      evaluateDay(
        "2026-12-13",
        { date: "2026-12-13", checkInMinute: null, checkOutMinute: null, workedMinutes: 0, statusOverride: "absent" },
        false,
        today,
        policy,
      ),
    ).toMatchObject({ status: "weekly_off", credit: 0 });
  });
});

describe("automatic 11:00 check-in is never counted as present on its own", () => {
  // 2026-12-07 is a Monday (working day).
  const auto = { ...rec("2026-12-07", "11:00", "22:00"), autoUnconfirmed: true };

  it("a past day with only the auto check-in (auto-closed at 22:00) needs review and earns no pay", () => {
    const d = evaluateDay("2026-12-07", auto, false, "2026-12-10", policy);
    expect(d.status).toBe("needs_review");
    expect(d.credit).toBe(0);
    expect(d.workedMinutes).toBe(0);
    const s = summarizeDays([d], policy);
    expect(s.needsReview).toBe(1);
    expect(s.present).toBe(0);
    expect(s.payableDays).toBe(0);
  });

  it("once the admin confirms (override present) it counts normally", () => {
    const d = evaluateDay("2026-12-07", { ...auto, statusOverride: "present" }, false, "2026-12-10", policy);
    expect(d.status).toBe("present");
    expect(d.credit).toBe(1);
  });

  it("a real check-in (not auto) is unaffected", () => {
    expect(evaluateDay("2026-12-07", rec("2026-12-07", "10:05", "22:00"), false, "2026-12-10", policy).status).toBe("present");
  });

  it("today it still shows as in progress, because the person can still check in", () => {
    expect(evaluateDay("2026-12-07", { ...auto, checkOutMinute: null, workedMinutes: 0 }, false, "2026-12-07", policy, 700).status).toBe("in_progress");
  });

  it("weekly off / holiday stay as they are", () => {
    expect(evaluateDay("2026-12-06", { ...auto, date: "2026-12-06" }, false, "2026-12-10", policy).status).toBe("weekly_off");
  });
});
