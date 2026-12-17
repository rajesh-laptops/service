/** Staff: check-in closed after 11:00 AM + late request; Admin: late requests with approve/reject. */
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../setup/render";

const NAME = "TEST – Claude – delete me";
const D = "2026-12-16"; // Wednesday
const docs = vi.hoisted(() => ({ map: {} as Record<string, unknown>, cols: {} as Record<string, unknown[]>, role: "staff" as "staff" | "admin" }));
vi.mock("@/lib/data/firestore-hooks", () => ({
  useLiveCollection: (c: string | null) => ({ status: "success", data: c ? (docs.cols[c] ?? []) : [] }),
  useStaffProfiles: () => ({ status: "success", data: [] }),
  useLiveDoc: (p: string | null) => ({ status: "success", data: p ? (docs.map[p] ?? null) : null }),
}));
vi.mock("@/hooks/use-command", () => ({ useCommand: () => ({ run: async () => ({ ok: true, data: {} }), pending: false }) }));
vi.mock("@/features/auth/auth-provider", () => ({ useAuth: () => ({ profile: { uid: "s1", role: docs.role, permissions: [], displayName: NAME, status: "active" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/staff/attendance" }));

import { AdminAttendance } from "@/features/admin/people";
import { StaffAttendance } from "@/features/staff/portal";

beforeEach(() => {
  docs.map = {};
  docs.cols = {};
  docs.role = "staff";
});
afterEach(() => vi.useRealTimers());

describe("staff attendance after 11:00 AM", () => {
  it("before 11: check-in offered; from 11: closed and a late request offered instead", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${D}T10:30:00+05:30`) });
    const { unmount } = renderWithProviders(<StaffAttendance />);
    expect(screen.getByTestId("check-in")).toBeTruthy();
    expect(screen.queryByTestId("late-request")).toBeNull();
    unmount();

    vi.setSystemTime(new Date(`${D}T11:05:00+05:30`));
    renderWithProviders(<StaffAttendance />);
    expect(screen.queryByTestId("check-in")).toBeNull();
    expect(screen.getByTestId("checkin-closed").textContent).toContain("11:00 AM");
    expect(screen.getByTestId("late-request")).toBeTruthy();
  });

  it("auto-absent record: explains it and shows the request status live", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${D}T11:30:00+05:30`) });
    docs.map[`attendance/s1_${D}`] = { id: `s1_${D}`, staffId: "s1", date: D, checkInAt: null, checkOutAt: null, statusOverride: "absent", autoAbsent: true };
    docs.map[`lateRequests/s1_${D}`] = { id: `s1_${D}`, staffId: "s1", date: D, expectedTime: "11:45", reason: "Bus", status: "pending" };
    renderWithProviders(<StaffAttendance />);
    expect(screen.getByText(/didn.t check in by 11:00 AM/)).toBeTruthy();
    expect(screen.getByTestId("late-request-status").textContent).toContain("Waiting for the admin");
    expect(screen.queryByTestId("check-in")).toBeNull();
  });
});

describe("admin late requests", () => {
  it("lists pending requests with Approve and Reject", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${D}T11:30:00+05:30`) });
    docs.role = "admin";
    docs.cols.lateRequests = [{ id: `s1_${D}`, staffId: "s1", staffName: NAME, date: D, expectedTime: "11:45", reason: "Bus was late", status: "pending" }];
    renderWithProviders(<AdminAttendance />);
    const card = screen.getByTestId("late-requests");
    expect(card.textContent).toContain(NAME);
    expect(card.textContent).toContain("11:45 AM");
    expect(screen.getByTestId(`late-approve-s1_${D}`)).toBeTruthy();
    expect(card.textContent).toContain("Reject");
  });
});
