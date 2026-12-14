/**
 * Customer archive / reactivate / delete and WhatsApp duplicate protection, run through the real
 * command gateway against an in-memory Firestore. Only sign-in and Storage are stubbed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "../setup/fake-firestore";

type TestCaller = { uid: string; role: "admin" | "staff"; displayName: string; permissions: string[]; status: "active" };
const h = vi.hoisted(() => ({
  db: null as unknown as FakeDb,
  caller: null as unknown as TestCaller,
  uploads: [] as { folder: string; filename: string; bytes: number }[],
  uploadFails: false,
}));
vi.mock("../../../../packages/server/src/firebase", async (orig) => ({ ...(await orig<object>()), db: () => h.db, isAdminConfigured: () => true }));
vi.mock("../../../../packages/server/src/modules/users", async (orig) => ({
  ...(await orig<object>()),
  verifyIdTokenStrict: async () => ({ uid: h.caller.uid }),
  loadCaller: async () => ({ ...h.caller }),
}));
vi.mock("../../../../packages/server/src/media-storage", async (orig) => ({
  ...(await orig<object>()),
  uploadMediaObject: async (bytes: Buffer, o: { folder: string; filename: string }) => {
    if (h.uploadFails) throw new Error("storage down");
    h.uploads.push({ folder: o.folder, filename: o.filename, bytes: bytes.length });
    return { key: `${o.folder}/${o.filename}`, url: `/api/media/${o.folder}/${o.filename}` };
  },
}));

import { executeCommand } from "@lsc/server";

const NAME = "TEST – Claude – delete me";
const ADMIN: TestCaller = { uid: "admin1", role: "admin", displayName: NAME, permissions: [], status: "active" };

const run = <T = Record<string, unknown>>(command: string, input: unknown) =>
  executeCommand(command, input, { idToken: "t", requestId: "test", ip: "127.0.0.1", processNotifications: false }) as Promise<T>;
const as = (c: TestCaller) => { h.caller = c; };
let n = 0;
const rid = () => `test-req-${Date.now()}-${++n}-abcdefgh`;

const STAFF_MGR: TestCaller = { uid: "staff4", role: "staff", displayName: `${NAME} manager`, permissions: ["customers.view", "customers.manage", "services.view", "services.create"], status: "active" };
const STAFF_DESK: TestCaller = { uid: "staff5", role: "staff", displayName: `${NAME} desk`, permissions: ["services.view", "services.create", "invoices.create"], status: "active" };
const profiles = () => h.db.all("customerProfiles") as { id: string; archived?: boolean; name: string }[];

beforeEach(() => {
  h.db = new FakeDb();
  h.uploads = [];
  h.uploadFails = false;
  as(ADMIN);
});

async function addCustomer(phone = "9000000011") {
  return (await run<{ customerId: string }>("createCustomer", { name: NAME, phone })).customerId;
}

describe("archive and reactivate", () => {
  it("archived customers leave the list and search, keep their data, show in the archived list and can be reactivated", async () => {
    const id = await addCustomer();
    as(STAFF_MGR);
    await run("archiveCustomer", { customerId: id, reason: "Moved away" });
    expect(profiles()[0]).toMatchObject({ archived: true, name: NAME });
    expect((await run<{ customers: unknown[] }>("listCustomers", {})).customers).toHaveLength(0);
    expect((await run<{ customers: unknown[] }>("searchCustomers", { q: "9000000011" })).customers).toHaveLength(0);
    expect((await run<{ customers: { id: string }[] }>("listCustomers", { archived: true })).customers.map((c) => c.id)).toEqual([id]);
    await run("restoreCustomer", { customerId: id });
    expect(profiles()[0]!.archived).toBe(false);
    expect((await run<{ customers: unknown[] }>("searchCustomers", { q: "9000000011" })).customers).toHaveLength(1);
    expect(h.db.all("auditLogs").map((a) => a.action)).toEqual(expect.arrayContaining(["customer.archive", "customer.restore"]));
  });

  it("a returning archived customer is reactivated, not duplicated", async () => {
    const id = await addCustomer();
    await run("archiveCustomer", { customerId: id, reason: "Inactive" });
    const again = await run<{ customerId: string; duplicate: boolean }>("createCustomer", { name: "Different spelling", phone: "+91 90000 00011" });
    expect(again).toMatchObject({ customerId: id, duplicate: true });
    expect(profiles()).toHaveLength(1);
  });

  it("staff without 'manage customers' cannot archive; only the admin can delete", async () => {
    const id = await addCustomer();
    as(STAFF_DESK);
    await expect(run("archiveCustomer", { customerId: id, reason: "x x x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    as(STAFF_MGR);
    await expect(run("deleteCustomer", { customerId: id, reason: "Added by mistake" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("permanent delete", () => {
  it("deletes a customer with no records (after a reason), and records it in the audit log", async () => {
    const id = await addCustomer();
    expect(await run("getCustomerLinks", { customerId: id })).toEqual({ linked: [], canDelete: true });
    await run("deleteCustomer", { customerId: id, reason: "Added by mistake" });
    expect(profiles()).toHaveLength(0);
    expect(h.db.all("auditLogs").find((a) => a.action === "customer.delete")).toBeTruthy();
  });

  it("refuses to delete a customer who has a repair or an invoice — archive instead", async () => {
    const id = await addCustomer();
    await h.db.doc("serviceJobs/j9").set({ customerId: id, status: "DELIVERED" });
    expect(await run("getCustomerLinks", { customerId: id })).toEqual({ linked: ["repairs"], canDelete: false });
    await expect(run("deleteCustomer", { customerId: id, reason: "Cleanup" })).rejects.toMatchObject({ code: "BUSINESS_RULE" });
    const id2 = await addCustomer("9000000022");
    await run("createInvoice", { customerName: NAME, customerPhone: "9000000022", items: [{ productName: "Charger", quantity: 1, unitPricePaise: 100_000 }], gstRateBps: 0, paymentStatus: "paid", paymentMethod: "cash", clientRequestId: rid() });
    await expect(run("deleteCustomer", { customerId: id2, reason: "Cleanup" })).rejects.toMatchObject({ code: "BUSINESS_RULE" });
    expect(profiles()).toHaveLength(2);
  });
});

describe("WhatsApp opened log", () => {
  it("opening the same message twice within a minute is logged once", async () => {
    await h.db.doc("serviceJobs/w1").set({ id: "w1", code: "SRV-W1", repairId: "RLR-W1", customerId: "c", customerName: NAME, customerPhone: "+919000000033", status: "REPAIR_IN_PROGRESS", assignedTechnicianId: null, timeline: [] });
    as(STAFF_DESK);
    const a = await run<{ logged: boolean }>("logWhatsAppOpened", { serviceId: "w1", template: "order_balance" });
    const b = await run<{ logged: boolean }>("logWhatsAppOpened", { serviceId: "w1", template: "order_balance" });
    const c = await run<{ logged: boolean }>("logWhatsAppOpened", { serviceId: "w1", template: "ready" });
    expect([a.logged, b.logged, c.logged]).toEqual([true, false, true]);
  });
});
