import { mergeSettings, toAppError } from "@lsc/server";
import { createBookingSchema, isRealDateKey } from "@lsc/validation";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SlotPicker } from "@/features/public/forms";
import type * as ApiClientModule from "@/lib/api/client";
import { renderWithProviders } from "../setup/render";

const mockRunCommand = vi.fn();
vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof ApiClientModule>();
  return { ...actual, runCommand: (...args: unknown[]) => mockRunCommand(...args) };
});

const DATE = "2026-12-04";
const slots = (available: number[]) =>
  ["10:00", "11:00", "12:00"].map((slot, i) => ({ slot, available: available[i] ?? 0, past: false }));

function renderPicker(onChange = vi.fn()) {
  renderWithProviders(<SlotPicker maxDaysAhead={7} date={DATE} slot="" onChange={onChange} />);
  return onChange;
}

describe("Slot date validation", () => {
  it("accepts real calendar dates and rejects impossible ones", () => {
    expect(isRealDateKey("2026-12-04")).toBe(true);
    expect(isRealDateKey("2028-02-29")).toBe(true);
    expect(isRealDateKey("2026-02-29")).toBe(false);
    expect(isRealDateKey("2026-02-31")).toBe(false);
    expect(isRealDateKey("2026-13-01")).toBe(false);
    expect(isRealDateKey("04-12-2026")).toBe(false);
  });

  it("booking schema rejects an impossible preferred date", () => {
    const r = createBookingSchema.safeParse({ preferredDate: "2026-02-31" });
    expect(r.success).toBe(false);
    expect(r.error?.issues.some((i) => i.path[0] === "preferredDate")).toBe(true);
  });
});

describe("Booking settings fallbacks", () => {
  it("never lets malformed stored settings break slot lookups", () => {
    const s = mergeSettings({ booking: { slots: null, maxPerSlot: 0, maxDaysAhead: -3 }, holidays: null, workingHours: [] } as never);
    expect(s.booking.slots.length).toBeGreaterThan(0);
    expect(s.booking.maxPerSlot).toBeGreaterThan(0);
    expect(s.booking.maxDaysAhead).toBeGreaterThan(0);
    expect(s.holidays).toEqual([]);
    expect(s.workingHours).toHaveLength(7);
  });

  it("drops slots the booking form cannot accept and de-duplicates the rest", () => {
    const s = mergeSettings({ booking: { slots: ["11:00", "10:00", "10:00", "25:99", "13:37"], maxPerSlot: 2, maxDaysAhead: 10 } });
    expect(s.booking.slots).toEqual(["10:00", "11:00"]);
    expect(s.booking.maxPerSlot).toBe(2);
  });
});

describe("Database errors are classified without exposing details", () => {
  it.each([
    [9, "DATABASE_INDEX_MISSING"],
    [7, "DATABASE_PERMISSION_DENIED"],
    [14, "DATABASE_UNAVAILABLE"],
    [4, "DATABASE_TIMEOUT"],
    [16, "DATABASE_UNAUTHENTICATED"],
  ])("gRPC %i -> %s", (code, rule) => {
    const e = toAppError(Object.assign(new Error("secret internal detail"), { code }));
    expect(e.code).toBe("INTERNAL");
    expect(e.rule).toBe(rule);
    expect(e.expose).toBe(false);
  });

  it("unknown errors stay generic", () => {
    expect(toAppError(new Error("boom")).rule).toBeUndefined();
  });
});

describe("Slot page states", () => {
  beforeEach(() => mockRunCommand.mockReset());

  it("shows real slots and lets the customer pick an available one", async () => {
    mockRunCommand.mockResolvedValue({ ok: true, data: { date: DATE, closed: false, reason: "open", fullyBooked: false, noSlotsLeft: false, slots: slots([2, 0, 1]) } });
    const onChange = renderPicker();
    expect(screen.getByTestId("slots-loading")).toBeInTheDocument();
    const first = await screen.findByTestId("slot-10:00");
    expect(screen.getByTestId("slot-11:00")).toBeDisabled();
    await userEvent.click(first);
    expect(onChange).toHaveBeenCalledWith(DATE, "10:00");
    expect(mockRunCommand).toHaveBeenCalledWith("getSlotAvailability", { date: DATE });
  });

  it("shows a fully booked message", async () => {
    mockRunCommand.mockResolvedValue({ ok: true, data: { date: DATE, closed: false, reason: "open", fullyBooked: true, noSlotsLeft: false, slots: slots([0, 0, 0]) } });
    renderPicker();
    expect(await screen.findByTestId("slots-notice")).toHaveTextContent(/fully booked/i);
  });

  it("shows a no-slots-left message for today after the last slot", async () => {
    mockRunCommand.mockResolvedValue({ ok: true, data: { date: DATE, closed: false, reason: "open", fullyBooked: false, noSlotsLeft: true, slots: [] } });
    renderPicker();
    expect(await screen.findByTestId("slots-notice")).toHaveTextContent(/no more slots/i);
  });

  it.each([
    ["holiday", /holiday/i],
    ["closed_day", /closed on this day/i],
    ["past", /already passed/i],
    ["too_far", /earlier date/i],
  ])("explains a closed day (%s)", async (reason, text) => {
    mockRunCommand.mockResolvedValue({ ok: true, data: { date: DATE, closed: true, reason, slots: slots([0, 0, 0]) } });
    renderPicker();
    expect(await screen.findByTestId("slots-notice")).toHaveTextContent(text);
    expect(screen.queryByTestId("slot-10:00")).toBeNull();
  });

  it.each([
    [{ code: "INTERNAL", rule: "NETWORK", message: "x" }, /offline/i],
    [{ code: "INTERNAL", rule: "TIMEOUT", message: "x" }, /too long/i],
    [{ code: "INTERNAL", rule: "DATABASE_INDEX_MISSING", message: "x" }, /temporarily unavailable/i],
    [{ code: "NOT_CONFIGURED", message: "x" }, /not available right now/i],
    [{ code: "VALIDATION_FAILED", rule: "INVALID_DATE", message: "x" }, /not valid/i],
    [{ code: "RATE_LIMITED", message: "x" }, /too many requests/i],
    [{ code: "INTERNAL", rule: "INVALID_RESPONSE", message: "x" }, /unexpected response/i],
    [{ code: "INTERNAL", message: "x" }, /could not load slots/i],
  ])("shows a specific error and never fake slots (%o)", async (error, text) => {
    mockRunCommand.mockResolvedValue({ ok: false, error });
    renderPicker();
    expect(await screen.findByTestId("slots-error")).toHaveTextContent(text);
    expect(screen.queryByTestId("slot-10:00")).toBeNull();
  });

  it("treats a malformed success payload as an invalid response", async () => {
    mockRunCommand.mockResolvedValue({ ok: true, data: { date: "1999-01-01", closed: false } });
    renderPicker();
    expect(await screen.findByTestId("slots-error")).toHaveTextContent(/unexpected response/i);
  });

  it("retries after a failure and then shows slots", async () => {
    mockRunCommand
      .mockResolvedValueOnce({ ok: false, error: { code: "INTERNAL", rule: "NETWORK", message: "x" } })
      .mockResolvedValueOnce({ ok: true, data: { date: DATE, closed: false, reason: "open", slots: slots([1, 1, 1]) } });
    renderPicker();
    await userEvent.click(await screen.findByTestId("slots-retry"));
    await waitFor(() => expect(screen.getByTestId("slot-12:00")).toBeEnabled());
    expect(mockRunCommand).toHaveBeenCalledTimes(2);
  });
});

describe("Error toasts show the specific server reason", () => {
  it("uses the server message for conflicts and business rules", async () => {
    const { apiErrorText } = await import("@/lib/feedback/notify");
    const t = ((k: string) => `generic:${k}`) as never;
    expect(apiErrorText(t, { code: "CONFLICT", message: "You have already checked in today." })).toBe("You have already checked in today.");
    expect(apiErrorText(t, { code: "BUSINESS_RULE", message: "Complete the intake checklist first." })).toBe("Complete the intake checklist first.");
  });

  it("keeps generic, translated text for internal, auth and generic validation errors", async () => {
    const { apiErrorText } = await import("@/lib/feedback/notify");
    const t = ((k: string) => `generic:${k}`) as never;
    expect(apiErrorText(t, { code: "INTERNAL", message: "stack trace here" })).toBe("generic:errors.INTERNAL");
    expect(apiErrorText(t, { code: "UNAUTHENTICATED", message: "token expired" })).toBe("generic:errors.UNAUTHENTICATED");
    expect(apiErrorText(t, { code: "VALIDATION_FAILED", message: "Some fields are invalid." })).toBe("generic:errors.VALIDATION_FAILED");
    expect(apiErrorText(t, { code: "CONFLICT", message: "" })).toBe("generic:errors.CONFLICT");
  });
});

describe("Attendance check-in evidence", () => {
  it("accepts an empty check-in (camera unavailable) and a selfie with a blink flag", async () => {
    const { checkInSchema } = await import("@lsc/validation");
    expect(checkInSchema.parse(undefined)).toEqual({});
    expect(checkInSchema.parse({ photoUrl: "https://media.example.test/attendance/u1/2026-12-05/a.jpg", blinkVerified: true }).blinkVerified).toBe(true);
  });

  it("rejects unsafe photo references and unknown fields (no client-supplied times or status)", async () => {
    const { checkInSchema } = await import("@lsc/validation");
    expect(checkInSchema.safeParse({ photoUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(checkInSchema.safeParse({ checkInAt: "09:00" }).success).toBe(false);
    expect(checkInSchema.safeParse({ verification: "photo_blink" }).success).toBe(false);
  });
});

describe("Centralized business configuration, coordinates & SEO structured data", () => {
  it("enforces https://laptoprefix.in, Asia/Kolkata, 10:00–22:00 every day, and exact coordinates 18.436719, 79.123160", async () => {
    const { BUSINESS_DEFAULTS, resolveBusinessInfo } = await import("@/config/business");
    expect(BUSINESS_DEFAULTS.website).toBe("https://laptoprefix.in");
    expect(BUSINESS_DEFAULTS.timezone).toBe("Asia/Kolkata");
    expect(BUSINESS_DEFAULTS.coordinates).toEqual({ latitude: 18.436719, longitude: 79.12316 });
    expect(BUSINESS_DEFAULTS.coordinatesLabel).toBe("18.436719, 79.123160");
    expect(BUSINESS_DEFAULTS.hoursLabel).toBe("Monday – Sunday, 10:00 AM – 10:00 PM (IST)");
    expect(BUSINESS_DEFAULTS.workingHours).toHaveLength(7);
    for (const entry of BUSINESS_DEFAULTS.workingHours) {
      expect(entry.open).toBe(true);
      expect(entry.from).toBe("10:00");
      expect(entry.to).toBe("22:00");
    }

    const info = resolveBusinessInfo(null);
    expect(info.coordinates).toEqual({ latitude: 18.436719, longitude: 79.12316 });
    expect(info.mapUrl).toContain("18.436719,79.123160");
    expect(info.directionsUrl).toContain("18.436719,79.123160");
  });

  it("embeds exact coordinates in mapEmbedSrc, VisitUs, and LocalBusinessJsonLd", async () => {
    const { mapEmbedSrc, VisitUs } = await import("@/features/public/business");
    const { LocalBusinessJsonLd } = await import("@/features/public/seo");
    expect(mapEmbedSrc(null)).toBe("https://www.google.com/maps?q=18.436719,79.123160&z=17&output=embed");

    const { container } = renderWithProviders(
      <>
        <LocalBusinessJsonLd profile={null} />
        <VisitUs profile={null} />
      </>,
    );
    expect(screen.getByTestId("business-coordinates")).toHaveTextContent("18.436719, 79.123160");
    expect(screen.getByTestId("directions-button")).toHaveAttribute("href", expect.stringContaining("18.436719,79.123160"));
    expect(screen.getByTestId("map-embed")).toHaveAttribute("src", "https://www.google.com/maps?q=18.436719,79.123160&z=17&output=embed");

    const ldScript = container.querySelector('script[type="application/ld+json"]');
    expect(ldScript).not.toBeNull();
    const jsonLd = JSON.parse(ldScript!.textContent || "{}");
    expect(jsonLd.url).toBe("https://laptoprefix.in");
    expect(jsonLd.geo).toEqual({
      "@type": "GeoCoordinates",
      latitude: 18.436719,
      longitude: 79.12316,
    });
    expect(jsonLd.openingHoursSpecification).toHaveLength(7);
    for (const spec of jsonLd.openingHoursSpecification) {
      expect(spec.opens).toBe("10:00");
      expect(spec.closes).toBe("22:00");
    }
  });
});

