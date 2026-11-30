import {
  formatCurrency,
  formatDate,
  formatPhone,
  formatTime,
  greetingKeyFor,
  hourInBusinessTimezone,
  initials,
  toBusinessDateKey,
} from "@/lib/utils/format";

describe("formatting (Asia/Kolkata, INR)", () => {
  it("formats INR with Indian digit grouping", () => {
    expect(formatCurrency(12345678)).toBe("₹1,23,456.78");
    expect(formatCurrency(0)).toBe("₹0.00");
  });
  it("formats dates in IST regardless of device timezone", () => {
    // 2026-01-01T20:00Z is 2 Jan 01:30 IST
    expect(toBusinessDateKey("2026-01-01T20:00:00Z")).toBe("2026-01-02");
    expect(formatDate("2026-01-01T20:00:00Z")).toContain("02");
    expect(formatTime("2026-01-01T20:00:00Z").toLowerCase()).toContain("1:30");
  });
  it("computes the hour in IST", () => {
    expect(hourInBusinessTimezone("2026-06-01T03:30:00Z")).toBe(9);
  });
  it("chooses greetings by hour", () => {
    expect(greetingKeyFor(6)).toBe("dashboard.greeting.morning");
    expect(greetingKeyFor(13)).toBe("dashboard.greeting.afternoon");
    expect(greetingKeyFor(20)).toBe("dashboard.greeting.evening");
    expect(greetingKeyFor(2)).toBe("dashboard.greeting.evening");
  });
  it("renders localized dates", () => {
    expect(formatDate("2026-03-15T06:00:00Z", "hi")).toMatch(/2026/);
    expect(formatDate("2026-03-15T06:00:00Z", "te")).toMatch(/2026/);
  });
  it("formats phones and initials", () => {
    expect(formatPhone("+919876543210")).toBe("+91 98765 43210");
    expect(initials("Ravi Kumar Reddy")).toBe("RR");
    expect(initials("")).toBe("?");
  });
  it("throws on invalid dates", () => {
    expect(() => formatDate("not-a-date")).toThrow(RangeError);
  });
});
