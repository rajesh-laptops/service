import { describe, expect, it } from "vitest";
import {
  buildWhatsAppLink,
  customerStatusText,
  DEFAULT_WA_TEMPLATES,
  formatRupees,
  normalizeWaPhone,
  renderWaTemplate,
  repairBucketOf,
  stagePath,
  templateForStatus,
  WA_PLACEHOLDERS,
  WA_TEMPLATE_KEYS,
} from "@lsc/business-rules";
import { formatRepairId } from "@lsc/server";
import { createWalkInServiceSchema, dealerSubmissionSchema, intakeChecklistSchema, saveWhatsAppTemplatesSchema, updateDealerSubmissionSchema, setRepairStageSchema, updateRepairDetailsSchema } from "@lsc/validation";

const vars = {
  customerName: "Ravi Kumar",
  repairId: "RLR-101",
  laptop: "HP Pavilion 15",
  problem: "Screen flickers & no charging",
  estimate: "₹2,500",
  status: "Received",
  shopName: "Rajesh Laptop Repairs",
  shopPhone: "+91 91824 57516",
  shopAddress: "Mukarampura, Karimnagar – 505001",
  trackingLink: "https://laptoprefix.in/track?id=RLR-101",
};

describe("Indian mobile validation for wa.me", () => {
  it("accepts 10-digit mobiles starting 6–9 in common formats", () => {
    expect(normalizeWaPhone("9876543210")).toBe("9876543210");
    expect(normalizeWaPhone("+91 98765 43210")).toBe("9876543210");
    expect(normalizeWaPhone("919876543210")).toBe("9876543210");
    expect(normalizeWaPhone("09876543210")).toBe("9876543210");
    expect(normalizeWaPhone("+91-6000-000-000")).toBe("6000000000");
  });
  it("rejects invalid numbers", () => {
    for (const bad of ["", null, undefined, "12345", "5876543210", "98765432101", "abcdefghij", "+1 415 555 0100"]) expect(normalizeWaPhone(bad)).toBeNull();
  });
});

describe("wa.me links", () => {
  it("builds the official Click-to-Chat URL with +91 and an encoded message", () => {
    const msg = "Hello Ravi & family?\nRepair ID: RLR-101 #1 100%";
    const link = buildWhatsAppLink("+919876543210", msg)!;
    expect(link.startsWith("https://wa.me/919876543210?text=")).toBe(true);
    expect(link).toBe(`https://wa.me/919876543210?text=${encodeURIComponent(msg)}`);
    expect(new URL(link).searchParams.get("text")).toBe(msg);
    expect(link).not.toMatch(/[\s&#]text|\n/);
  });
  it("returns no link for an invalid number (never a broken redirect)", () => {
    expect(buildWhatsAppLink("12345", "hi")).toBeNull();
  });
});

describe("message templates", () => {
  it("has exactly the four templates and fills every placeholder", () => {
    expect([...WA_TEMPLATE_KEYS]).toEqual(["received", "repaired", "ready", "delivered"]);
    for (const k of WA_TEMPLATE_KEYS) {
      const out = renderWaTemplate(DEFAULT_WA_TEMPLATES[k], vars);
      expect(out).not.toMatch(/\{\w+\}/);
      expect(out).toContain("Ravi Kumar");
      expect(out).toContain("RLR-101");
      expect(out).toContain("HP Pavilion 15");
      expect(out).toContain("Rajesh Laptop Repairs");
      expect(out).toContain("+91 91824 57516");
      expect(out).toContain("Karimnagar");
    }
    expect(renderWaTemplate(DEFAULT_WA_TEMPLATES.received, vars)).toContain("Screen flickers & no charging");
    expect(renderWaTemplate(DEFAULT_WA_TEMPLATES.received, vars)).toContain("₹2,500");
  });
  it("leaves unknown placeholders visible so the owner spots typos", () => {
    expect(renderWaTemplate("Hi {customerName} {oops}", vars)).toBe("Hi Ravi Kumar {oops}");
  });
  it("documents every placeholder used by the defaults", () => {
    const used = new Set(Object.values(DEFAULT_WA_TEMPLATES).flatMap((t) => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1])));
    for (const u of used) expect(WA_PLACEHOLDERS).toContain(u);
  });
  it("validates edited templates", () => {
    const ok = { received: "Hello {customerName}!", repaired: "Repaired {repairId}", ready: "Ready {repairId}", delivered: "Delivered {repairId}" };
    expect(saveWhatsAppTemplatesSchema.safeParse(ok).success).toBe(true);
    expect(saveWhatsAppTemplatesSchema.safeParse({ ...ok, ready: "hi" }).success).toBe(false);
    expect(saveWhatsAppTemplatesSchema.safeParse({ ...ok, delivered: "x".repeat(1501) }).success).toBe(false);
  });
  it("picks the template that matches the status", () => {
    expect(templateForStatus("LAPTOP_RECEIVED")).toBe("received");
    expect(templateForStatus("DIAGNOSIS_IN_PROGRESS")).toBe("received");
    expect(templateForStatus("REPAIR_COMPLETED")).toBe("repaired");
    expect(templateForStatus("READY_FOR_COLLECTION")).toBe("ready");
    expect(templateForStatus("PAYMENT_PENDING")).toBe("ready");
    expect(templateForStatus("DELIVERED")).toBe("delivered");
    expect(customerStatusText("READY_FOR_COLLECTION")).toBe("Ready to collect");
  });
  it("formats rupees for messages", () => {
    expect(formatRupees(250000)).toBe("₹2,500");
    expect(formatRupees(null)).toBe("To be confirmed");
    expect(formatRupees(0)).toBe("To be confirmed");
  });
});

describe("repair stages", () => {
  it("buckets statuses for the dashboard", () => {
    expect(repairBucketOf("INTAKE_COMPLETED")).toBe("received");
    expect(repairBucketOf("REPAIR_IN_PROGRESS")).toBe("in_progress");
    expect(repairBucketOf("TESTING_PASSED")).toBe("repaired");
    expect(repairBucketOf("READY_FOR_COLLECTION")).toBe("ready");
    expect(repairBucketOf("DELIVERED")).toBe("delivered");
    expect(repairBucketOf("CANCELLED")).toBe("cancelled");
  });
  it("walks forward through the full workflow to the requested stage", () => {
    const p = stagePath("INTAKE_COMPLETED", "delivered")!;
    expect(p.at(-1)).toBe("DELIVERED");
    expect(p).toContain("APPROVED");
    expect(p).toContain("QUALITY_TESTING");
    expect(p).not.toContain("ASSIGNED_TO_TECHNICIAN"); // technician assignment is optional
    expect(stagePath("INTAKE_COMPLETED", "diagnosis")).toEqual(["DIAGNOSIS_IN_PROGRESS"]);
    expect(stagePath("REPAIR_COMPLETED", "ready")).toEqual(["QUALITY_TESTING", "TESTING_PASSED", "READY_FOR_COLLECTION"]);
    expect(stagePath("READY_FOR_COLLECTION", "payment")).toEqual(["PAYMENT_PENDING"]);
  });
  it("is a no-op in the same stage and refuses to go backwards", () => {
    expect(stagePath("ASSIGNED_TO_TECHNICIAN", "received")).toEqual([]);
    expect(stagePath("READY_FOR_COLLECTION", "repaired")).toBeNull();
    expect(stagePath("DELIVERED", "received")).toBeNull();
  });
  it("validates stage and detail edits", () => {
    expect(setRepairStageSchema.safeParse({ serviceId: "abc123", stage: "ready" }).success).toBe(true);
    expect(setRepairStageSchema.safeParse({ serviceId: "abc123", stage: "teleported" }).success).toBe(false);
    const d = updateRepairDetailsSchema.safeParse({ serviceId: "abc123", customerName: "Ravi", customerPhone: "98765 43210", brand: "HP", model: "15s", problemDescription: "No display", estimatedAmountPaise: 150000 });
    expect(d.success && d.data.customerPhone).toBe("+919876543210");
    expect(updateRepairDetailsSchema.safeParse({ serviceId: "abc123", customerName: "Ravi", customerPhone: "12345", brand: "HP", model: "15s", problemDescription: "No display" }).success).toBe(false);
  });
});

describe("laptop registration", () => {
  const base = { customer: { name: "Ravi Kumar", phone: "9876543210" }, laptop: { brand: "HP", model: "Pavilion 15" }, problemDescription: "No display", clientRequestId: "req_1234567890abcdef" };
  it("needs only name, mobile and brand/model; problem, estimate and status are optional", () => {
    const { problemDescription: _p, ...noProblem } = base;
    const r0 = createWalkInServiceSchema.safeParse(noProblem);
    expect(r0.success && r0.data.problemDescription).toBe("");
    const r = createWalkInServiceSchema.safeParse(base);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.initialStage).toBe("received");
      expect(r.data.problemCategory).toBe("other");
      expect(r.data.intake.powerCondition).toBe("not_checked");
      expect(r.data.estimatedAmountPaise).toBeUndefined();
    }
    expect(createWalkInServiceSchema.safeParse({ ...base, estimatedAmountPaise: 250000, initialStage: "ready" }).success).toBe(true);
  });
  it("rejects missing required fields and invalid mobiles", () => {
    expect(createWalkInServiceSchema.safeParse({ ...base, customer: { name: "Ravi Kumar", phone: "12345" } }).success).toBe(false);
    expect(createWalkInServiceSchema.safeParse({ ...base, problemDescription: "x".repeat(1501) }).success).toBe(false);
    expect(createWalkInServiceSchema.safeParse({ ...base, laptop: { brand: "", model: "X" } }).success).toBe(false);
    expect(createWalkInServiceSchema.safeParse({ ...base, initialStage: "diagnosis" }).success).toBe(false);
  });
});

describe("Repair IDs", () => {
  it("formats sequential IDs starting at RLR-101", () => {
    expect(formatRepairId(101)).toBe("RLR-101");
    expect(formatRepairId(102)).toBe("RLR-102");
    expect(formatRepairId(1234)).toBe("RLR-1234");
    expect(formatRepairId(1)).toBe("RLR-101");
  });
});

describe("problem description is optional for every role", () => {
  it("dealer submissions can be sent without a description", () => {
    const r = dealerSubmissionSchema.safeParse({ endCustomerName: "Ravi", endCustomerPhone: "9876543210", laptop: { brand: "HP", model: "15s" }, problemCategory: "other", physicalCondition: "Good", preferredLocale: "en", clientRequestId: "req_1234567890" });
    expect(r.success && r.data.description).toBe("");
  });
  it("a partial dealer update never wipes the saved description or photos", () => {
    const r = updateDealerSubmissionSchema.parse({ submissionId: "abc123", notes: "more info" });
    expect("description" in r).toBe(false);
    expect("images" in r).toBe(false);
  });
  it("the intake checklist accepts an empty reported issue", () => {
    const r = intakeChecklistSchema.safeParse({ deviceCondition: "good", screenCondition: "good", bodyCondition: "good", keyboardCondition: "good", powerCondition: "powers_on", customerAcknowledged: true });
    expect(r.success && r.data.customerReportedIssue).toBe("");
  });
});
