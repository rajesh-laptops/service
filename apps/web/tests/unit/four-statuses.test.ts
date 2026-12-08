/**
 * The four customer-facing repair statuses: mapping of every internal (and legacy) status, and the
 * real setCustomerStatus workflow (history, staff/admin rules, money guard) on an in-memory Firestore.
 */
import { CUSTOMER_STATUSES, customerStatusOf, customerStatusText, customerStepOf } from "@lsc/business-rules";
import { SERVICE_STATUSES, type ServiceStatus } from "@lsc/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "../setup/fake-firestore";

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb, role: "staff" as "staff" | "admin" }));
vi.mock("../../../../packages/server/src/firebase", async (orig) => ({ ...(await orig<object>()), db: () => h.db, isAdminConfigured: () => true }));
vi.mock("../../../../packages/server/src/modules/users", async (orig) => ({
  ...(await orig<object>()),
  verifyIdTokenStrict: async () => ({ uid: h.role === "admin" ? "admin1" : "staff1" }),
  loadCaller: async () => (h.role === "admin"
    ? { uid: "admin1", role: "admin", displayName: "TEST Admin", permissions: [], status: "active" }
    : { uid: "staff1", role: "staff", displayName: "TEST Staff Ravi", permissions: ["services.view", "services.update"], status: "active" }),
}));

import { executeCommand } from "@lsc/server";

const run = (input: Record<string, unknown>) => executeCommand("setCustomerStatus", input, { idToken: "t", requestId: "test", ip: "127.0.0.1", processNotifications: false }) as Promise<{ changed: boolean; status: ServiceStatus; customerStatus: string }>;

function seedJob(status: ServiceStatus, extra: Record<string, unknown> = {}) {
  h.db.docs.set("serviceJobs/job1", {
    id: "job1", code: "SVC-1", repairId: "RLR-101", customerName: "TEST – Claude – delete me", customerPhone: "+919876543210", status,
    laptop: { brand: "HP", model: "15s" }, source: { type: "walk_in", refId: null }, intakeCompleted: true, testingPassed: false,
    finance: { chargesTotalPaise: 0, netPaidPaise: 0 }, approvedEstimateId: null, holdFromStatus: null, deleted: false, ...extra,
  });
}
const job = () => h.db.docs.get("serviceJobs/job1")!;
const timeline = () => h.db.all("serviceJobs/job1/timeline");

beforeEach(() => {
  h.db = new FakeDb();
  h.db.docs.set("settings/business", { profile: { businessName: "Rajesh Laptop Repairs" } });
  h.role = "staff";
});

describe("mapping: every internal status shows as one of four (or on hold / cancelled)", () => {
  it("covers all statuses, legacy ones included", () => {
    for (const s of SERVICE_STATUSES) expect(["received", "estimation", "repaired", "delivered", "on_hold", "cancelled"]).toContain(customerStatusOf(s));
    expect(customerStatusOf("DIAGNOSIS_IN_PROGRESS")).toBe("received");
    expect(customerStatusOf("AWAITING_CUSTOMER_APPROVAL")).toBe("estimation");
    expect(customerStatusOf("REPAIR_IN_PROGRESS")).toBe("estimation");
    expect(customerStatusOf("READY_FOR_COLLECTION")).toBe("repaired");
    expect(customerStatusOf("PAYMENT_PENDING")).toBe("repaired");
    expect(customerStatusOf("WARRANTY_ACTIVE")).toBe("delivered");
    expect(customerStatusText("QUALITY_TESTING")).toBe("Estimation");
    expect(customerStepOf("ON_HOLD", "REPAIR_IN_PROGRESS")).toBe("estimation");
    expect(customerStepOf("CANCELLED")).toBeNull();
    expect(CUSTOMER_STATUSES).toEqual(["received", "estimation", "repaired", "delivered"]);
  });
});

describe("Update status (setCustomerStatus)", () => {
  it("staff move Received → Estimation → Repaired → Delivered; each step saved with time and staff", async () => {
    seedJob("LAPTOP_RECEIVED");
    const r1 = await run({ serviceId: "job1", status: "estimation", estimatedAmountPaise: 250_000, note: "Hinge + keyboard" });
    expect(r1).toMatchObject({ changed: true, customerStatus: "estimation" });
    expect(job()).toMatchObject({ customerStatus: "estimation", estimatedAmountPaise: 250_000, lastStatusBy: { uid: "staff1", name: "TEST Staff Ravi" } });
    await run({ serviceId: "job1", status: "repaired" });
    expect(job().customerStatus).toBe("repaired");
    expect(job().status).toBe("READY_FOR_COLLECTION");
    await run({ serviceId: "job1", status: "delivered" });
    expect(job()).toMatchObject({ status: "DELIVERED", customerStatus: "delivered" });
    // full internal history kept; the customer sees one entry per update
    const tl = timeline();
    expect(tl.length).toBeGreaterThan(4);
    expect(tl.every((e) => e.actor && (e.actor as { name: string }).name === "TEST Staff Ravi")).toBe(true);
    expect(tl.filter((e) => e.visibility === "customer").map((e) => String(e.message).split(" — ")[0])).toEqual(expect.arrayContaining(["Estimation", "Repaired", "Delivered"]));
    expect(h.db.all("auditLogs").filter((a) => a.action === "service.customer_status")).toHaveLength(3);
  });

  it("choosing the current status changes nothing (no duplicate update)", async () => {
    seedJob("REPAIR_IN_PROGRESS");
    const before = timeline().length;
    const r = await run({ serviceId: "job1", status: "estimation" });
    expect(r.changed).toBe(false);
    expect(timeline().length).toBe(before);
    expect(job().status).toBe("REPAIR_IN_PROGRESS");
  });

  it("staff cannot move a repair back; an admin can (audited correction)", async () => {
    seedJob("READY_FOR_COLLECTION");
    await expect(run({ serviceId: "job1", status: "received" })).rejects.toThrow(/Only an admin/);
    h.role = "admin";
    const r = await run({ serviceId: "job1", status: "received" });
    expect(r).toMatchObject({ changed: true, customerStatus: "received" });
    expect(job().status).toBe("LAPTOP_RECEIVED");
    expect(h.db.all("auditLogs").find((a) => a.action === "service.customer_status")!.summary).toMatch(/correction/);
  });

  it("delivering with money due needs an admin reason", async () => {
    seedJob("READY_FOR_COLLECTION", { finance: { chargesTotalPaise: 300_000, netPaidPaise: 100_000 } });
    await expect(run({ serviceId: "job1", status: "delivered" })).rejects.toThrow(/still due/);
    await expect(run({ serviceId: "job1", status: "delivered", overrideReason: "x" })).rejects.toThrow(/admin/i);
    h.role = "admin";
    await run({ serviceId: "job1", status: "delivered", overrideReason: "Customer pays by UPI tomorrow" });
    expect(job().status).toBe("DELIVERED");
  });

  it("legacy repairs (no customerStatus field) work from their internal status", async () => {
    seedJob("DIAGNOSIS_COMPLETED");
    expect(job().customerStatus).toBeUndefined();
    const r = await run({ serviceId: "job1", status: "repaired" });
    expect(r.changed).toBe(true);
    expect(job().customerStatus).toBe("repaired");
  });

  it("deleted repairs cannot be updated", async () => {
    seedJob("LAPTOP_RECEIVED", { deleted: true });
    await expect(run({ serviceId: "job1", status: "estimation" })).rejects.toThrow(/deleted/);
  });
});
