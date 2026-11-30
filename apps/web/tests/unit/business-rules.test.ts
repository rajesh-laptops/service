import {
  can,
  canTransitionBooking,
  canTransitionServiceJob,
  formatDisplayId,
  isServiceJobActive,
  isServiceJobTerminal,
  maskIdentifier,
  maskPhone,
  permissionsFor,
  rupeesToPaise,
  SERVICE_JOB_TRANSITIONS,
} from "@lsc/business-rules";
import { SERVICE_JOB_STATUSES } from "@lsc/constants";

describe("service job state machine", () => {
  it("defines transitions for every status", () => {
    for (const s of SERVICE_JOB_STATUSES) expect(SERVICE_JOB_TRANSITIONS[s]).toBeDefined();
  });
  it("allows the happy path and blocks skipping steps", () => {
    expect(canTransitionServiceJob("received", "diagnosing")).toBe(true);
    expect(canTransitionServiceJob("ready_for_collection", "delivered")).toBe(true);
    expect(canTransitionServiceJob("received", "delivered")).toBe(false);
    expect(canTransitionServiceJob("delivered", "in_repair")).toBe(false);
  });
  it("classifies active and terminal states", () => {
    expect(isServiceJobActive("in_repair")).toBe(true);
    expect(isServiceJobActive("ready_for_collection")).toBe(false);
    expect(isServiceJobTerminal("delivered")).toBe(true);
    expect(isServiceJobTerminal("cancelled")).toBe(true);
  });
  it("booking transitions", () => {
    expect(canTransitionBooking("pending", "confirmed")).toBe(true);
    expect(canTransitionBooking("completed", "pending")).toBe(false);
  });
});

describe("permissions", () => {
  it("only admin manages staff credentials and WhatsApp configuration", () => {
    expect(can("admin", "staff.manageCredentials")).toBe(true);
    for (const role of ["staff", "dealer", "customer"] as const) {
      expect(can(role, "staff.manageCredentials")).toBe(false);
      expect(can(role, "whatsapp.configure")).toBe(false);
      expect(can(role, "settings.manage")).toBe(false);
    }
  });
  it("dealers and customers cannot view other customers' contacts", () => {
    expect(can("dealer", "customers.viewContact")).toBe(false);
    expect(can("customer", "customers.viewContact")).toBe(false);
    expect(can("staff", "customers.viewContact")).toBe(true);
  });
  it("unauthenticated callers have no permissions", () => {
    expect(can(null, "dashboard.view")).toBe(false);
    expect(can(undefined, "dashboard.view")).toBe(false);
  });
  it("admin does not receive self-service permissions", () => {
    expect(permissionsFor("admin")).not.toContain("own.services.view");
  });
});

describe("display helpers", () => {
  it("masks phone numbers and identifiers", () => {
    expect(maskPhone("+919876543210")).toBe("+91 98•••••210");
    expect(maskIdentifier("123456789012345")).toBe("••••••2345");
    expect(maskIdentifier("12")).toBe("••");
  });
  it("formats display ids and money", () => {
    expect(formatDisplayId("SRV", 2026, 42)).toBe("SRV-2026-000042");
    expect(rupeesToPaise(1234.565)).toBe(123457);
  });
});
