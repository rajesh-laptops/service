/** 11:00 IST auto check-in: staff who haven't checked in get a personal "please check in" message (once). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "../setup/fake-firestore";

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb, pushed: [] as string[] }));
vi.mock("../../../../packages/server/src/firebase", async (orig) => ({ ...(await orig<object>()), db: () => h.db, isAdminConfigured: () => true }));
vi.mock("../../../../packages/server/src/notifications/push", async (orig) => ({ ...(await orig<object>()), deliverPushForNotification: async (id: string) => { h.pushed.push(id); return { sent: 1, failed: 0 }; } }));

import { autoCheckInAttendance } from "../../../../packages/server/src/modules/attendance";

// A Wednesday 11:05 IST (working day with default policy).
const at = new Date("2026-12-16T05:35:00.000Z");

beforeEach(async () => {
  h.db = new FakeDb();
  h.pushed = [];
  await h.db.doc("staffProfiles/s1").set({ uid: "s1", name: "Ravi Kumar", status: "active" });
  await h.db.doc("staffProfiles/s2").set({ uid: "s2", name: "TEST – Claude – delete me", status: "active" });
  await h.db.doc("staffProfiles/s3").set({ uid: "s3", name: "Sita Devi", status: "active" });
  // s3 already checked in at 10:02.
  await h.db.doc("attendance/s3_2026-12-16").set({ id: "s3_2026-12-16", staffId: "s3", date: "2026-12-16", checkInAt: new Date("2026-12-16T04:32:00.000Z") });
});

describe("11 AM auto check-in message", () => {
  it("messages each staff member who hadn't checked in, by first name, and pushes it to their phone", async () => {
    const r = await autoCheckInAttendance(at);
    expect(r.recorded).toBe(2);
    const notes = h.db.all("notifications") as { id: string; recipientUid: string; title: string; body: string; link: string }[];
    expect(notes.map((n) => n.recipientUid).sort()).toEqual(["s1", "s2"]);
    const ravi = notes.find((n) => n.recipientUid === "s1")!;
    expect(ravi.title).toBe("Ravi, please check in");
    expect(ravi.body).toMatch(/^Hi Ravi, you haven't checked in yet today/);
    expect(ravi.link).toBe("/staff/attendance");
    expect(h.pushed.sort()).toEqual(["att-auto-2026-12-16-s1", "att-auto-2026-12-16-s2"]);
  });

  it("running again (Vercel + Firebase backup) never sends a second message", async () => {
    await autoCheckInAttendance(at);
    await autoCheckInAttendance(at);
    expect(h.db.all("notifications")).toHaveLength(2);
    expect(h.pushed).toHaveLength(2);
  });
});
