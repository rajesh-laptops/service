import { canStaffActOnJob } from "@lsc/business-rules";
import { addServicePhotosSchema, updateRepairIdentifiersSchema } from "@lsc/validation";
import { describe, expect, it } from "vitest";

describe("repair access without assignment", () => {
  const staff = (permissions: string[]) => ({ uid: "s1", role: "staff" as const, status: "active" as const, permissions: permissions as never });
  it("any active staff who can view repairs can act on any repair", () => {
    expect(canStaffActOnJob(staff(["services.view"]), "someone-else")).toBe(true);
    expect(canStaffActOnJob(staff(["services.view"]), null)).toBe(true);
    expect(canStaffActOnJob(staff(["dashboard.view"]), "s1")).toBe(false);
    expect(canStaffActOnJob({ ...staff(["services.view"]), status: "disabled" as never }, "s1")).toBe(false);
  });
});

describe("Repair ID / Laptop ID changes", () => {
  it("normalises to upper case and validates format", () => {
    const r = updateRepairIdentifiersSchema.parse({ serviceId: "abcdefghij", repairId: " rlr-ab12-cd34 ", laptopId: "lt-0042", reason: "Typo fix" });
    expect(r.repairId).toBe("RLR-AB12-CD34");
    expect(r.laptopId).toBe("LT-0042");
    expect(updateRepairIdentifiersSchema.safeParse({ serviceId: "abcdefghij", repairId: "bad id!", reason: "x fix" }).success).toBe(false);
    expect(updateRepairIdentifiersSchema.parse({ serviceId: "abcdefghij", laptopId: "", reason: "clear tag" }).laptopId).toBe("");
  });
  it("photo uploads need a category and 1–20 files", () => {
    expect(addServicePhotosSchema.safeParse({ serviceId: "abcdefghij", category: "damage", urls: [] }).success).toBe(false);
    expect(addServicePhotosSchema.safeParse({ serviceId: "abcdefghij", category: "damage", urls: ["/api/media/repairs/abcdefghij/photos/a.jpg"] }).success).toBe(true);
    expect(addServicePhotosSchema.safeParse({ serviceId: "abcdefghij", category: "selfie", urls: ["/api/media/x.jpg"] }).success).toBe(false);
  });
});
