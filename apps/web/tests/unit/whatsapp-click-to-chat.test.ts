import { describe, expect, it } from "vitest";
import {
  buildTelLink,
  buildWhatsAppLink,
  buildWhatsAppWebLink,
  formatIndianMobile,
  GOOGLE_REVIEW_URL,
  resolveBusinessWhatsAppNumber,
  WA_REVIEW_TEMPLATES,
  customerStatusText,
  DEFAULT_WA_TEMPLATES,
  formatRupees,
  normalizeWaPhone,
  renderWaTemplate,
  repairBucketOf,
  stagePath,
  templateForStatus,
  WA_PLACEHOLDERS,
  WA_PLACEHOLDER_ALIASES,
  orderBalanceVariables,
  formatAmountPlain,
  WA_TEMPLATE_KEYS,
} from "@lsc/business-rules";
import { formatRepairId } from "@lsc/server";
import { problemCategoryOf, problemLabel, problemSummary, PROBLEM_GROUPS } from "@lsc/constants";
import { WA_TEMPLATE_KEY_VALUES, createWalkInServiceSchema, dealerSubmissionSchema, intakeChecklistSchema, saveWhatsAppTemplatesSchema, updateDealerSubmissionSchema, setRepairStageSchema, updateRepairDetailsSchema } from "@lsc/validation";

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
  paidAmount: "₹2,500",
  balance: "Nil (fully paid)",
  reviewLink: GOOGLE_REVIEW_URL,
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
  it("formats verified Indian mobiles and builds tel: links safely", () => {
    expect(formatIndianMobile("9876543210")).toBe("+91 98765 43210");
    expect(formatIndianMobile("+91 91824 57516")).toBe("+91 91824 57516");
    expect(formatIndianMobile("12345")).toBeNull();
    expect(buildTelLink("09876543210")).toBe("tel:+919876543210");
    expect(buildTelLink("invalid")).toBeNull();
  });
  it("resolves the configured official business WhatsApp number before falling back", () => {
    expect(resolveBusinessWhatsAppNumber({ whatsappNumber: "9000112233", phone: "9888776655" })).toBe("+91 90001 12233");
    expect(resolveBusinessWhatsAppNumber({ whatsappNumber: "", phone: "+91 98887 76655" })).toBe("+91 98887 76655");
    expect(resolveBusinessWhatsAppNumber(null)).toBe("+91 91824 57516");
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
  it("has the repair templates (Order received – payment balance replaces the three removed ones) and fills every placeholder", () => {
    expect([...WA_TEMPLATE_KEYS]).toEqual(["received", "order_balance", "estimate", "ready", "payment", "delivered", "thank_you"]);
    expect([...WA_TEMPLATE_KEY_VALUES]).toEqual([...WA_TEMPLATE_KEYS]);
    for (const k of WA_TEMPLATE_KEYS.filter((x) => x !== "order_balance")) {
      const out = renderWaTemplate(DEFAULT_WA_TEMPLATES[k], vars);
      expect(out).not.toMatch(/\{\w+\}|undefined|null/);
      expect(out).toContain("Ravi Kumar");
      expect(out).toContain("RLR-101");
      expect(out).toContain("Rajesh Laptop Repairs");
      expect(out).toContain("+91 91824 57516");
      expect(out).toContain("Karimnagar");
    }
    expect(renderWaTemplate(DEFAULT_WA_TEMPLATES.received, vars)).toContain("Screen flickers & no charging");
    expect(renderWaTemplate(DEFAULT_WA_TEMPLATES.received, vars)).toContain("₹2,500");
  });
  it("asks for a Google review once the repair is finished (and as a short feedback line on 'received', owner's wording)", () => {
    expect(GOOGLE_REVIEW_URL).toBe("https://g.page/r/CXcojrqoYpdZEAE/review");
    for (const k of WA_TEMPLATE_KEYS) {
      const out = renderWaTemplate(DEFAULT_WA_TEMPLATES[k], vars);
      expect(out.includes(GOOGLE_REVIEW_URL)).toBe(WA_REVIEW_TEMPLATES.includes(k) || k === "received");
    }
    expect([...WA_REVIEW_TEMPLATES].sort()).toEqual(["delivered", "payment", "thank_you"]);
  });
  it("never prints undefined or empty values", () => {
    const out = renderWaTemplate(DEFAULT_WA_TEMPLATES.received, { customerName: "", repairId: "RLR-101", problem: undefined as unknown as string, estimate: "undefined" });
    expect(out).toContain("Dear Customer");
    expect(out).toContain("To be checked");
    expect(out).toContain("To be confirmed");
    expect(out).not.toMatch(/undefined|\{\w+\}/);
  });
  it("builds a WhatsApp Web link for desktop", () => {
    expect(buildWhatsAppWebLink("9876543210", "Hi & bye")).toBe(`https://web.whatsapp.com/send?phone=919876543210&text=${encodeURIComponent("Hi & bye")}`);
    expect(buildWhatsAppWebLink("123", "x")).toBeNull();
  });
  it("Order received – payment balance uses the exact format, with live amounts and an optional delivery date", () => {
    const amounts = orderBalanceVariables({ source: "invoice", totalPaise: 1_000_000, receivedPaise: 250_000, balancePaise: 750_000, expectedDelivery: "2026-12-20", checkedAtMs: 1 }, () => "20 Dec 2026")!;
    const out = renderWaTemplate(DEFAULT_WA_TEMPLATES.order_balance, { ...vars, orderId: "RLR-101", orderDetails: "HP Pavilion 15 – Screen", ...amounts });
    expect(out).toBe(
      "Hello Ravi Kumar,\n\nYour order has been successfully received!\n\nOrder ID: RLR-101\nOrder Details: HP Pavilion 15 – Screen\nTotal Amount: ₹10,000\nAdvance Paid: ₹2,500\nRemaining Balance: ₹7,500\nExpected Delivery: 20 Dec 2026\n\nThank you for choosing Rajesh Laptop Repairs!",
    );
    const noDate = orderBalanceVariables({ source: "repair", totalPaise: 150_050, receivedPaise: 0, balancePaise: 150_050, expectedDelivery: null, checkedAtMs: 1 }, String)!;
    expect(renderWaTemplate(DEFAULT_WA_TEMPLATES.order_balance, { ...vars, ...noDate })).toContain("Total Amount: ₹1,500.50\nAdvance Paid: ₹0\nRemaining Balance: ₹1,500.50\n\nThank you");
    // No amount yet → nothing to send (never a ₹0 or made-up total).
    expect(orderBalanceVariables({ source: "none", totalPaise: 0, receivedPaise: 0, balancePaise: 0, expectedDelivery: null, checkedAtMs: 1 }, String)).toBeNull();
    expect(formatAmountPlain(123_456_789)).toBe("12,34,567.89");
  });
  it("leaves unknown placeholders visible so the owner spots typos", () => {
    expect(renderWaTemplate("Hi {customerName} {oops}", vars)).toBe("Hi Ravi Kumar {oops}");
  });
  it("documents every placeholder used by the defaults", () => {
    const used = new Set(Object.values(DEFAULT_WA_TEMPLATES).flatMap((t) => [...t.matchAll(/\{\{\s*(\w+)\s*\}\}|\{(\w+)\}/g)].map((m) => WA_PLACEHOLDER_ALIASES[m[1] ?? ""] ?? m[1] ?? m[2])));
    for (const u of used) expect(WA_PLACEHOLDERS).toContain(u);
  });
  it("validates edited templates", () => {
    const ok = { received: "Hello {customerName}!", repaired: "Repaired {repairId}", ready: "Ready {repairId}", delivered: "Delivered {repairId}" };
    expect(saveWhatsAppTemplatesSchema.safeParse(ok).success).toBe(true);
    expect(saveWhatsAppTemplatesSchema.safeParse({ thank_you: "Thanks {customerName}, review: {reviewLink}" }).success).toBe(true);
    expect(saveWhatsAppTemplatesSchema.safeParse({ ...ok, ready: "hi" }).success).toBe(false);
    expect(saveWhatsAppTemplatesSchema.safeParse({ ...ok, delivered: "x".repeat(1501) }).success).toBe(false);
  });
  it("picks the template that matches the status", () => {
    expect(templateForStatus("LAPTOP_RECEIVED")).toBe("received");
    expect(templateForStatus("DIAGNOSIS_IN_PROGRESS")).toBe("received");
    expect(templateForStatus("DIAGNOSIS_COMPLETED")).toBe("received");
    expect(templateForStatus("AWAITING_CUSTOMER_APPROVAL")).toBe("estimate");
    expect(templateForStatus("REPAIR_IN_PROGRESS")).toBe("order_balance");
    expect(templateForStatus("REPAIR_COMPLETED")).toBe("ready");
    expect(templateForStatus("READY_FOR_COLLECTION")).toBe("ready");
    expect(templateForStatus("PAYMENT_PENDING")).toBe("ready");
    expect(templateForStatus("PAID")).toBe("payment");
    expect(templateForStatus("DELIVERED")).toBe("delivered");
    expect(templateForStatus("CLOSED")).toBe("thank_you");
    // Customers see one of the four statuses.
    expect(customerStatusText("READY_FOR_COLLECTION")).toBe("Repaired");
    expect(customerStatusText("REPAIR_IN_PROGRESS")).toBe("Estimation");
    expect(customerStatusText("CANCELLED")).toBe("Cancelled");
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

describe("problem list", () => {
  it("has the eight professional groups with unique keys", () => {
    expect(PROBLEM_GROUPS.map((g) => g.label)).toEqual(["Power & Motherboard", "Display", "Charging & Battery", "Keyboard & Touchpad", "Cooling & Performance", "Storage & Memory", "Body & Hinges", "Software"]);
    const keys = PROBLEM_GROUPS.flatMap((g) => g.items.map((i) => i.key));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBe(36);
  });
  it("labels, categorises and summarises problems", () => {
    expect(problemLabel("dc_jack_damaged")).toBe("DC Jack Damaged");
    expect(problemCategoryOf("no_display")).toBe("display");
    expect(problemSummary(["no_display", "not_charging"], "Dropped yesterday")).toBe("No Display, Not Charging — Dropped yesterday");
    expect(problemSummary([], "")).toBe("");
  });
  it("accepts several problems at registration and rejects unknown ones", () => {
    const base = { customer: { name: "Ravi Kumar", phone: "9876543210" }, laptop: { brand: "HP", model: "15s" }, clientRequestId: "req_1234567890abcdef" };
    const r = createWalkInServiceSchema.safeParse({ ...base, problems: ["no_display", "not_charging"] });
    expect(r.success && r.data.problems).toEqual(["no_display", "not_charging"]);
    expect(createWalkInServiceSchema.safeParse({ ...base, problems: ["teleport"] }).success).toBe(false);
  });
});
