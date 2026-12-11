import { describe, expect, it } from "vitest";
import { attendanceCorrectionSchema, settingsUpdateSchema } from "@lsc/validation";

const base = { staffId: "u1", date: "2026-12-06", checkIn: "10:00", reason: "Forgot to check out" };

describe("attendance correction & policy validation", () => {
  it("rejects a check-out that is not after check-in, on the check-out field", () => {
    const r = attendanceCorrectionSchema.safeParse({ ...base, checkOut: "07:00" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["checkOut"]);
    expect(attendanceCorrectionSchema.safeParse({ ...base, checkOut: "10:00" }).success).toBe(false);
  });

  it("accepts an evening check-out or no check-out", () => {
    expect(attendanceCorrectionSchema.safeParse({ ...base, checkOut: "19:00" }).success).toBe(true);
    expect(attendanceCorrectionSchema.safeParse(base).success).toBe(true);
  });

  it("allows omitting check-in when statusOverride is absent, and requires check-in otherwise", () => {
    expect(
      attendanceCorrectionSchema.safeParse({
        staffId: "u1",
        date: "2026-12-07",
        statusOverride: "absent",
        reason: "Uninformed absence",
      }).success,
    ).toBe(true);

    const missingIn = attendanceCorrectionSchema.safeParse({
      staffId: "u1",
      date: "2026-12-07",
      statusOverride: "half_day",
      reason: "Left early",
    });
    expect(missingIn.success).toBe(false);
    expect(missingIn.error?.issues[0]?.path).toEqual(["checkIn"]);
  });

  it("rejects half-day threshold equal to or exceeding total shift hours", () => {
    const invalid = settingsUpdateSchema.safeParse({
      attendance: {
        shiftStart: "10:00",
        shiftEnd: "16:00",
        graceMinutes: 15,
        halfDayBelowHours: 6,
      },
    });
    expect(invalid.success).toBe(false);

    const valid = settingsUpdateSchema.safeParse({
      attendance: {
        shiftStart: "10:00",
        shiftEnd: "22:00",
        graceMinutes: 15,
        earlyDepartureGraceMinutes: 15,
        halfDayBelowHours: 6,
        monthlyWorkingDays: 26,
      },
    });
    expect(valid.success).toBe(true);
  });
});
