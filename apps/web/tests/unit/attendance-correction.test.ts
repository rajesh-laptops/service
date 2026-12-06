import { describe, expect, it } from "vitest";
import { attendanceCorrectionSchema } from "@lsc/validation";

const base = { staffId: "u1", date: "2026-12-06", checkIn: "10:00", reason: "Forgot to check out" };

describe("attendance correction form", () => {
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
});
