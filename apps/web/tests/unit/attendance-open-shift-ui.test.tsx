/**
 * Regression: a shift that is still open (no check-out yet) must show as "in progress", never as a
 * half day with an early departure. The bug: a missing check-out was read as "now".
 */
import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../setup/render";

vi.mock("@/lib/data/firestore-hooks", () => ({
  useLiveCollection: () => ({ status: "success", data: [] }),
  useStaffProfiles: () => ({ status: "success", data: [] }), useLiveDoc: () => ({ status: "success", data: null }),
}));
vi.mock("@/hooks/use-command", () => ({ useCommand: () => ({ run: async () => ({ ok: true, data: {} }), pending: false }) }));

import { resolveAttendancePolicy } from "@lsc/business-rules";
import { AttendanceReports } from "@/features/attendance/attendance-reports";
import { formatDateRange, toBusinessDateKey } from "@/lib/utils/format";

const ts = (ms: number) => ({ toDate: () => new Date(ms), toMillis: () => ms }) as never;

describe("open shift in the attendance report", () => {
  afterEach(() => vi.useRealTimers());
  it("today's open shift is In progress, not Half day / Early out", () => {
    // Fixed afternoon time: "2 hours ago" must be the same day (the test failed just after midnight).
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-16T08:30:00.000Z") });
    const today = toBusinessDateKey(new Date());
    const checkIn = Date.now() - 2 * 60 * 60_000;
    renderWithProviders(
      <AttendanceReports
        scope="self"
        selfId="u1"
        selfName="TEST – Claude – delete me"
        externalRecords={[{ id: `u1_${today}`, staffId: "u1", staffName: "TEST – Claude – delete me", date: today, checkInAt: ts(checkIn), checkOutAt: null, workedMinutes: 0, late: false, corrected: false, verification: "photo", checkInMethod: "staff" } as never]}
        externalRecordsLoading={false}
        externalLeaves={[]}
        externalPolicy={resolveAttendancePolicy({ shiftStart: "00:00", shiftEnd: "23:59", graceMinutes: 1440 })}
        externalPolicyLoading={false}
      />,
    );
    const report = screen.getByTestId("attendance-reports");
    const text = report.textContent ?? "";
    // Today's row: open session with live hours, labelled as working.
    expect(text).toMatch(/– — · 2h 00mWorking/);
    // Summary: no half day and no early departure counted for the open shift.
    expect(text).toContain("Half 0");
    expect(text).toContain("Early 0");
  });
});

describe("leave dates", () => {
  it("shows one date for a single day and a short range otherwise", () => {
    expect(formatDateRange("2026-12-12", "2026-12-12")).toBe("12 Dec 2026");
    expect(formatDateRange("2026-12-12", "2026-12-14")).toBe("12 – 14 Dec 2026");
    expect(formatDateRange("2026-12-30", "2027-01-02")).toBe("30 Dec – 2 Jan 2027");
  });
});
