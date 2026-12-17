/**
 * 11:00 AM IST: staff who haven't checked in are marked ABSENT (not present), check-in closes,
 * and a late arrival goes through a request the admin approves (which adds the attendance).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "../setup/fake-firestore";

type TestCaller = { uid: string; role: "admin" | "staff"; displayName: string; permissions: string[]; status: "active" };
const h = vi.hoisted(() => ({ db: null as unknown as FakeDb, pushed: [] as string[], caller: null as unknown as TestCaller }));
vi.mock("../../../../packages/server/src/firebase", async (orig) => ({ ...(await orig<object>()), db: () => h.db, isAdminConfigured: () => true }));
vi.mock("../../../../packages/server/src/notifications/push", async (orig) => ({ ...(await orig<object>()), deliverPushForNotification: async (id: string) => { h.pushed.push(id); return { sent: 1, failed: 0 }; } }));
vi.mock("../../../../packages/server/src/modules/users", async (orig) => ({
  ...(await orig<object>()),
  verifyIdTokenStrict: async () => ({ uid: h.caller.uid }),
  loadCaller: async () => ({ ...h.caller }),
}));

import { executeCommand } from "@lsc/server";
import { autoMarkAbsentAttendance } from "../../../../packages/server/src/modules/attendance";

const NAME = "TEST – Claude – delete me";
const D = "2026-12-16"; // a Wednesday (working day with the default policy)
const at = (ist: string) => new Date(`${D}T${ist}:00+05:30`);
const RAVI: TestCaller = { uid: "s1", role: "staff", displayName: "Ravi Kumar", permissions: [], status: "active" };
const ADMIN: TestCaller = { uid: "a1", role: "admin", displayName: `${NAME} admin`, permissions: [], status: "active" };
let n = 0;
const run = <T = Record<string, unknown>>(command: string, input: unknown) =>
  executeCommand(command, input, { idToken: "t", requestId: `test-req-${++n}-abcdefgh`, ip: "127.0.0.1", processNotifications: false }) as Promise<T>;
const fails = (p: Promise<unknown>) => p.then(() => null, (e: { message?: string; details?: { rule?: string } }) => e.details?.rule ?? e.message ?? "error");
const att = async (uid: string) => (await h.db.doc(`attendance/${uid}_${D}`).get()).data() as Record<string, unknown> | undefined;

beforeEach(async () => {
  h.db = new FakeDb();
  h.pushed = [];
  h.caller = RAVI;
  await h.db.doc("users/s1").set({ uid: "s1", role: "staff", status: "active", displayName: "Ravi Kumar" });
  await h.db.doc("staffProfiles/s1").set({ uid: "s1", name: "Ravi Kumar", status: "active" });
  await h.db.doc("staffProfiles/s2").set({ uid: "s2", name: NAME, status: "active" });
  await h.db.doc("staffProfiles/s3").set({ uid: "s3", name: "Sita Devi", status: "active" });
  // s3 checked in at 10:02.
  await h.db.doc(`attendance/s3_${D}`).set({ id: `s3_${D}`, staffId: "s3", date: D, checkInAt: at("10:02") });
});
afterEach(() => vi.useRealTimers());

describe("11 AM auto absent", () => {
  it("marks everyone who hasn't checked in as absent (never present) and tells them about the late request", async () => {
    const r = await autoMarkAbsentAttendance(at("11:00"));
    expect(r.markedAbsent).toBe(2);
    const ravi = (await att("s1"))!;
    expect(ravi.statusOverride).toBe("absent");
    expect(ravi.autoAbsent).toBe(true);
    expect(ravi.checkInAt).toBeNull();
    expect((await att("s3"))!.statusOverride).toBeUndefined(); // checked in: untouched
    const notes = h.db.all("notifications") as { recipientUid: string; title: string; body: string; link: string }[];
    expect(notes.map((x) => x.recipientUid).sort()).toEqual(["s1", "s2"]);
    const note = notes.find((x) => x.recipientUid === "s1")!;
    expect(note.title).toBe("Ravi, you're marked absent today");
    expect(note.body).toContain("late request");
    expect(note.link).toBe("/staff/attendance");
    expect(h.pushed.sort()).toEqual([`att-absent-${D}-s1`, `att-absent-${D}-s2`]);
  });

  it("runs only once per day (Vercel + Firebase backup) and never before 11:00 or on a weekly off", async () => {
    await autoMarkAbsentAttendance(at("11:00"));
    await autoMarkAbsentAttendance(at("11:05"));
    expect(h.db.all("notifications")).toHaveLength(2);
    expect((await autoMarkAbsentAttendance(new Date(`${D}T10:59:00+05:30`))).skipped).toBe("before 11:00");
    expect((await autoMarkAbsentAttendance(new Date("2026-12-20T11:00:00+05:30"))).markedAbsent).toBe(0); // Sunday
  });

  it("skips staff on approved leave", async () => {
    await h.db.doc("leaveRequests/l1").set({ id: "l1", staffId: "s2", from: D, to: D, status: "approved" });
    expect((await autoMarkAbsentAttendance(at("11:00"))).markedAbsent).toBe(1);
    expect(await att("s2")).toBeUndefined();
  });
});

describe("check-in closes at 11:00 AM", () => {
  it("allows 10:59, refuses 11:00 and later", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at("11:00"));
    expect(await fails(run("checkIn", {}))).toMatch(/Check-in closed at 11:00 AM/);
    h.caller = { ...RAVI, uid: "s9" };
    vi.setSystemTime(new Date(`${D}T10:59:00+05:30`));
    expect(await fails(run("checkIn", {}))).toBeNull();
  });
});

describe("late arrival request → admin approval adds attendance", () => {
  it("staff requests, admin approves from the arrival time, staff can then check out", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at("11:00"));
    await autoMarkAbsentAttendance(at("11:00"));
    vi.setSystemTime(at("11:20"));
    const { requestId } = await run<{ requestId: string }>("requestLateArrival", { expectedTime: "11:45", reason: "Bus was late" });
    expect(requestId).toBe(`s1_${D}`);
    expect(await fails(run("requestLateArrival", { expectedTime: "11:45", reason: "Bus was late" }))).toMatch(/already waiting/);
    // Staff cannot approve.
    expect(await fails(run("decideLateArrival", { requestId, decision: "approved" }))).not.toBeNull();
    const adminNote = (h.db.all("notifications") as { recipientRole: string | null; title: string }[]).find((x) => x.recipientRole === "admin");
    expect(adminNote?.title).toBe("Late request from Ravi Kumar");

    h.caller = ADMIN;
    await run("decideLateArrival", { requestId, decision: "approved", checkIn: "11:50" });
    const rec = (await att("s1"))!;
    expect(rec.statusOverride).toBeNull();
    expect(rec.lateApproved).toBe(true);
    expect(rec.late).toBe(true);
    const ci = rec.checkInAt as { seconds?: number; _seconds?: number; toMillis?: () => number };
    expect(ci.toMillis?.() ?? (ci.seconds ?? ci._seconds ?? 0) * 1000).toBe(at("11:50").getTime());
    expect((rec.correctionHistory as unknown[]).length).toBe(1); // absent mark kept in history
    const req = (await h.db.doc(`lateRequests/${requestId}`).get()).data()!;
    expect(req.status).toBe("approved");
    expect(req.approvedCheckIn).toBe("11:50");
    expect(await fails(run("decideLateArrival", { requestId, decision: "approved" }))).not.toBeNull(); // only once

    h.caller = RAVI;
    vi.setSystemTime(at("18:00"));
    const out = await run<{ workedMinutes: number }>("checkOut", {});
    expect(out.workedMinutes).toBe(370);
  });

  it("a rejection needs a reason, keeps the day absent, and the staff member may ask again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at("11:10"));
    await autoMarkAbsentAttendance(at("11:10"));
    const { requestId } = await run<{ requestId: string }>("requestLateArrival", { expectedTime: "12:00", reason: "Doctor visit" });
    h.caller = ADMIN;
    expect(await fails(run("decideLateArrival", { requestId, decision: "rejected" }))).not.toBeNull();
    await run("decideLateArrival", { requestId, decision: "rejected", note: "Please take leave instead" });
    expect((await att("s1"))!.statusOverride).toBe("absent");
    h.caller = RAVI;
    expect(await fails(run("requestLateArrival", { expectedTime: "12:15", reason: "Doctor visit, now on the way" }))).toBeNull();
  });
});
