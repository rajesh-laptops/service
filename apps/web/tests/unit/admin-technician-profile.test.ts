/**
 * Regression (live 15 Dec, Admin → Attendance "Something went wrong"): assigning a repair to the
 * admin wrote a job counter into staffProfiles/{adminUid}, creating an empty staff record with no
 * name. Only real staff members may get a staff profile counter.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "../setup/fake-firestore";

type TestCaller = { uid: string; role: "admin" | "staff"; displayName: string; permissions: string[]; status: "active" };
const h = vi.hoisted(() => ({ db: null as unknown as FakeDb, caller: null as unknown as TestCaller }));
vi.mock("../../../../packages/server/src/firebase", async (orig) => ({ ...(await orig<object>()), db: () => h.db, isAdminConfigured: () => true }));
vi.mock("../../../../packages/server/src/modules/users", async (orig) => ({
  ...(await orig<object>()),
  verifyIdTokenStrict: async () => ({ uid: h.caller.uid }),
  loadCaller: async () => ({ ...h.caller }),
}));

import { executeCommand } from "@lsc/server";

const NAME = "TEST – Claude – delete me";
const ADMIN: TestCaller = { uid: "admin1", role: "admin", displayName: `${NAME} admin`, permissions: [], status: "active" };
let n = 0;
const run = (command: string, input: unknown) => executeCommand(command, input, { idToken: "t", requestId: `test-req-${++n}-abcdefgh`, ip: "127.0.0.1", processNotifications: false });

beforeEach(async () => {
  h.db = new FakeDb();
  h.caller = ADMIN;
  await h.db.doc("users/admin1").set({ uid: "admin1", role: "admin", status: "active", displayName: ADMIN.displayName });
  await h.db.doc("users/staff1").set({ uid: "staff1", role: "staff", status: "active", displayName: `${NAME} staff` });
  await h.db.doc("staffProfiles/staff1").set({ id: "staff1", name: `${NAME} staff`, status: "active", activeJobs: 0 });
  await h.db.doc("serviceJobs/j1").set({ id: "j1", code: "SRV-J1", repairId: "RLR-J1", customerId: "c", customerName: NAME, customerPhone: "+919000000044", status: "REPAIR_IN_PROGRESS", assignedTechnicianId: null, source: { type: "walk_in" }, laptop: { brand: "Dell", model: "Latitude" }, problems: [], problemDescription: "Screen flicker", timeline: [] });
});

describe("admin as technician", () => {
  it("does not create an empty staff profile, and counters still work for staff", async () => {
    await run("assignTechnician", { serviceId: "j1", technicianId: "admin1" });
    expect((await h.db.doc("staffProfiles/admin1").get()).exists).toBe(false);
    expect((await h.db.doc("serviceJobs/j1").get()).data()?.assignedTechnicianRole).toBe("admin");

    await run("assignTechnician", { serviceId: "j1", technicianId: "staff1" });
    expect((await h.db.doc("staffProfiles/admin1").get()).exists).toBe(false);
    expect((await h.db.doc("staffProfiles/staff1").get()).data()?.activeJobs).toBe(1);
  });
});
