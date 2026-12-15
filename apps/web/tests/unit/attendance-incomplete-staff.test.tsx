/**
 * Regression (live 15 Dec): Admin → Attendance showed "Something went wrong" because an incomplete
 * staff record (no name) broke the name sort. Assigning a repair to the admin created that record.
 */
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Providers } from "../setup/render";
const ts = (ms: number) => ({ toDate: () => new Date(ms), toMillis: () => ms });
const now = Date.now();
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const data: Record<string, unknown[]> = {
  attendance: [
    { id: `a_${today}`, staffId: "a", staffName: "TEST – Claude – delete me", date: today, checkInAt: ts(now - 3e6), checkOutAt: null, workedMinutes: 0, late: true, corrected: false, statusOverride: null, verification: "none", checkInPhotoUrl: null, checkOutMethod: null, checkInMethod: "auto", policySnapshot: { shiftStart: "10:00" }, updatedAt: null },
    { id: `b_${today}`, staffId: "b", staffName: "TEST B", date: today, checkInAt: ts(now - 9e6), checkOutAt: ts(now - 1e6), workedMinutes: 100, verification: "photo_blink", checkInMethod: "staff" },
  ],
  leaveRequests: [],
  staffProfiles: [{ id: "a", name: "TEST – Claude – delete me", status: "active" }, { id: "c", status: "active" }],
};
vi.mock("@/lib/data/firestore-hooks", () => ({
  useLiveCollection: (c: string | null) => ({ status: "success", data: c ? (data[c] ?? []) : [] }),
  // Unfiltered on purpose: the screen itself must survive an incomplete staff record.
  useStaffProfiles: (c: string | null) => ({ status: "success", data: c ? (data[c] ?? []) : [] }),
  useLiveDoc: () => ({ status: "success", data: null }),
}));
vi.mock("@/features/auth/auth-provider", () => ({ useAuth: () => ({ profile: { uid: "x", role: "admin", permissions: [], displayName: "TEST" } }) }));
import { AdminAttendance } from "@/features/admin/people";
describe("admin attendance", () => {
  it("renders with an auto check-in and a staff record that has no name", () => {
    const r = render(<Providers><AdminAttendance /></Providers>);
    expect(r.getAllByTestId("attendance-row").length).toBeGreaterThanOrEqual(2);
    expect(r.container.textContent).toContain("Auto");
  });
});
