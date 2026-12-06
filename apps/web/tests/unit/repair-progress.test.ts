import { SERVICE_STATUSES } from "@lsc/constants";
import { describe, expect, it } from "vitest";
import { REPAIR_STAGES, stageIndex } from "@/features/services/repair-progress";

describe("repair progress stages", () => {
  it("places every service status on a stage, in lifecycle order", () => {
    for (const s of SERVICE_STATUSES) {
      const i = stageIndex(s, "REPAIR_IN_PROGRESS");
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(REPAIR_STAGES.length);
    }
    expect(stageIndex("LAPTOP_RECEIVED")).toBe(0);
    expect(stageIndex("AWAITING_CUSTOMER_APPROVAL")).toBe(2);
    expect(stageIndex("PARTS_ORDERED")).toBe(3);
    expect(stageIndex("PAID")).toBe(5);
    expect(stageIndex("DELIVERED")).toBe(6);
    // On hold shows the stage it was paused at.
    expect(stageIndex("ON_HOLD", "QUALITY_TESTING")).toBe(4);
  });
});
