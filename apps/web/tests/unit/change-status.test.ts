import { planStatusChange, SERVICE_TRANSITIONS } from "@lsc/business-rules";
import type { ServiceStatus } from "@lsc/constants";
import { describe, expect, it } from "vitest";

const ALL = Object.keys(SERVICE_TRANSITIONS) as ServiceStatus[];

describe("Change status: every choice in the dialog can be saved", () => {
  it("Service created → Repair pending walks the workflow (was 'not allowed from the current status')", () => {
    const plan = planStatusChange("SERVICE_CREATED", "REPAIR_PENDING", true);
    expect(plan.kind).toBe("walk");
    if (plan.kind === "walk") expect(plan.path.at(-1)).toBe("REPAIR_PENDING");
  });

  it("Repair in progress → Delivered walks the workflow (was 'set by its dedicated workflow')", () => {
    const plan = planStatusChange("REPAIR_IN_PROGRESS", "DELIVERED", true);
    expect(plan.kind).toBe("walk");
    if (plan.kind === "walk") expect(plan.path.at(-1)).toBe("DELIVERED");
  });

  it("an admin can choose ANY status from ANY status (backward moves become audited corrections)", () => {
    for (const from of ALL) for (const to of ALL) {
      if (from === to) continue;
      expect(planStatusChange(from, to, true, "REPAIR_IN_PROGRESS").kind, `${from} → ${to}`).not.toBe("blocked");
    }
  });

  it("staff cannot move a repair backwards, but can go forward", () => {
    expect(planStatusChange("DELIVERED", "REPAIR_PENDING", false).kind).toBe("blocked");
    expect(planStatusChange("REPAIR_IN_PROGRESS", "DIAGNOSIS_PENDING", false).kind).toBe("blocked");
    expect(planStatusChange("DIAGNOSIS_PENDING", "READY_FOR_COLLECTION", false).kind).toBe("walk");
  });

  it("hold and cancel are one step from active repairs; on hold resumes to where it was", () => {
    expect(planStatusChange("REPAIR_IN_PROGRESS", "ON_HOLD", false)).toEqual({ kind: "walk", path: ["ON_HOLD"] });
    expect(planStatusChange("DIAGNOSIS_PENDING", "CANCELLED", false)).toEqual({ kind: "walk", path: ["CANCELLED"] });
    expect(planStatusChange("ON_HOLD", "REPAIR_IN_PROGRESS", false, "REPAIR_IN_PROGRESS")).toEqual({ kind: "walk", path: ["REPAIR_IN_PROGRESS"] });
    expect(planStatusChange("ON_HOLD", "DELIVERED", false, "REPAIR_IN_PROGRESS").kind).toBe("blocked");
    expect(planStatusChange("ON_HOLD", "DELIVERED", true, "REPAIR_IN_PROGRESS").kind).toBe("correction");
  });
});
