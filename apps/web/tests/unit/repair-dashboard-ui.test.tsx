import { SERVICE_CHARGES_NOTE } from "@lsc/business-rules";
import type { ServiceJobDoc } from "@lsc/shared-types";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as ApiClient from "@/lib/api/client";
import { renderWithProviders } from "../setup/render";

/* Real components; only Firebase (live data), auth and the command API are replaced. */
const state = vi.hoisted(() => ({
  jobs: [] as unknown[],
  settings: null as unknown,
  commands: [] as { name: string; input: unknown }[],
}));

vi.mock("@/features/auth/auth-provider", () => ({ useAuth: () => ({ profile: { uid: "admin1", role: "admin", permissions: [], displayName: "Owner" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/admin/services" }));
vi.mock("@/lib/data/firestore-hooks", () => ({
  useLiveCollection: (path: string | null) => (path === "serviceJobs" ? { status: "success", data: state.jobs } : { status: "success", data: [] }),
  useStaffProfiles: () => ({ status: "success", data: [] }), useLiveDoc: () => ({ status: "success", data: state.settings }),
}));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof ApiClient>()),
  runCommand: vi.fn(async (name: string, input: unknown) => {
    state.commands.push({ name, input });
    if (name === "getOrderBalance") return { ok: true, data: { source: "repair", totalPaise: 250_000, receivedPaise: 100_000, balancePaise: 150_000, expectedDelivery: null, checkedAtMs: 1 } };
    return { ok: true, data: { status: "READY_FOR_COLLECTION", customerStatus: "repaired", changed: true } };
  }),
}));

import { RepairDashboard } from "@/features/repairs/dashboard";
import { WhatsAppComposer } from "@/features/repairs/whatsapp";

const ts = (iso: string) => ({ toDate: () => new Date(iso), toMillis: () => Date.parse(iso) });
function job(id: string, over: Partial<ServiceJobDoc>): ServiceJobDoc & { id: string } {
  return {
    id,
    code: `VAR-2026-${id}`,
    repairId: `RLR-${id}`,
    customerName: "Customer",
    customerPhone: "+919876543210",
    laptop: { brand: "HP", model: "Pavilion 15", serialNumber: null },
    problemDescription: "No display",
    status: "INTAKE_COMPLETED",
    finance: { chargesTotalPaise: 0, netPaidPaise: 0, invoiceId: null, invoiceCode: null },
    createdAt: ts("2026-12-01T06:00:00Z"),
    ...over,
  } as unknown as ServiceJobDoc & { id: string };
}

beforeEach(() => {
  state.commands = [];
  state.settings = { profile: { businessName: "Rajesh Laptop Repairs", phone: "+919182457516", address: "Mukarampura", city: "Karimnagar", pincode: "505001" } };
  state.jobs = [
    job("103", { customerName: "Sita Devi", customerPhone: "+919000000003", laptop: { brand: "Dell", model: "Inspiron 3520", serialNumber: null }, status: "READY_FOR_COLLECTION", createdAt: ts("2026-12-05T06:00:00Z") }),
    job("102", { customerName: "Ravi Kumar", customerPhone: "+919876543210", status: "REPAIR_IN_PROGRESS", createdAt: ts("2026-12-03T06:00:00Z") }),
    job("101", { customerName: "Anil Rao", customerPhone: "+918888888888", laptop: { brand: "Lenovo", model: "IdeaPad 3", serialNumber: null }, status: "DELIVERED", createdAt: ts("2026-11-20T06:00:00Z") }),
  ];
});

const ids = () => screen.getAllByTestId("repair-row").map((r) => within(r).getByText(/^RLR-\d+$/).textContent);

describe("repair dashboard", () => {
  it("shows totals per status and lists newest first", () => {
    renderWithProviders(<RepairDashboard basePath="/admin/services" newHref="/admin/services/new" />);
    const stats = screen.getByTestId("repair-stats");
    expect(within(stats).getByText("Total repairs").nextSibling?.textContent).toBe("3");
    // Four customer-facing statuses only.
    expect(within(stats).getByText("Received").nextSibling?.textContent).toBe("0");
    expect(within(stats).getByText("Estimation").nextSibling?.textContent).toBe("1");
    expect(within(stats).getByText("Repaired").nextSibling?.textContent).toBe("1");
    expect(within(stats).getByText("Delivered").nextSibling?.textContent).toBe("1");
    expect(within(stats).queryByText("In progress")).toBeNull();
    expect(ids()).toEqual(["RLR-103", "RLR-102", "RLR-101"]);
  });

  it("searches by Repair ID, customer name, mobile and laptop", async () => {
    renderWithProviders(<RepairDashboard basePath="/admin/services" newHref="/admin/services/new" />);
    const box = screen.getByTestId("repair-search");
    for (const [q, expected] of [["rlr-102", ["RLR-102"]], ["sita", ["RLR-103"]], ["88888 88888", ["RLR-101"]], ["+91 98765", ["RLR-102"]], ["lenovo ideapad", ["RLR-101"]]] as const) {
      fireEvent.change(box, { target: { value: q } });
      await waitFor(() => expect(ids()).toEqual(expected));
    }
    fireEvent.change(box, { target: { value: "nothing-matches" } });
    await waitFor(() => expect(screen.getByText("No repairs match your search or filters.")).toBeTruthy());
    fireEvent.click(screen.getByTestId("repair-reset"));
    await waitFor(() => expect(ids()).toHaveLength(3));
  });

  it("filters by status and by date range", async () => {
    renderWithProviders(<RepairDashboard basePath="/admin/services" newHref="/admin/services/new" />);
    fireEvent.change(screen.getByTestId("repair-status-filter"), { target: { value: "delivered" } });
    await waitFor(() => expect(ids()).toEqual(["RLR-101"]));
    fireEvent.change(screen.getByTestId("repair-status-filter"), { target: { value: "all" } });
    fireEvent.change(screen.getByTestId("repair-from"), { target: { value: "2026-12-02" } });
    await waitFor(() => expect(ids()).toEqual(["RLR-103", "RLR-102"]));
    fireEvent.change(screen.getByTestId("repair-to"), { target: { value: "2026-12-04" } });
    await waitFor(() => expect(ids()).toEqual(["RLR-102"]));
  });

  it("paginates 20 per page", async () => {
    state.jobs = Array.from({ length: 45 }, (_, i) => job(String(200 + i), { createdAt: ts(new Date(Date.UTC(2026, 11, 1, 0, 45 - i)).toISOString()) }));
    renderWithProviders(<RepairDashboard basePath="/admin/services" newHref="/admin/services/new" />);
    expect(screen.getAllByTestId("repair-row")).toHaveLength(20);
    fireEvent.click(screen.getByTestId("repair-next"));
    fireEvent.click(screen.getByTestId("repair-next"));
    await waitFor(() => expect(screen.getAllByTestId("repair-row")).toHaveLength(5));
  });

  it("updates the status from a row and then offers the matching WhatsApp message", async () => {
    renderWithProviders(<RepairDashboard basePath="/admin/services" newHref="/admin/services/new" />);
    const row = screen.getAllByTestId("repair-row")[1]!; // RLR-102, repair in progress
    fireEvent.click(within(row).getByTestId("repair-update-status"));
    // Only the four statuses are offered.
    const options = await screen.findByTestId("customer-status-options");
    expect(within(options).getAllByRole("radio").map((b) => b.querySelector(".font-semibold")?.textContent)).toEqual(["Received", "Estimation", "Repaired", "Delivered"]);
    fireEvent.click(screen.getByTestId("customer-status-repaired"));
    fireEvent.click(screen.getByTestId("customer-status-save"));
    await waitFor(() => expect(state.commands).toContainEqual({ name: "setCustomerStatus", input: { serviceId: "102", status: "repaired" } }));
    // Composer opens with the matching "ready to collect" template selected.
    const tab = await screen.findByTestId("wa-template-ready");
    expect(tab.getAttribute("aria-selected")).toBe("true");
  });
});

describe("WhatsApp composer (Click-to-Chat)", () => {
  const j = job("101", { customerName: "Ravi Kumar", customerPhone: "+919876543210", status: "INTAKE_COMPLETED", estimatedAmountPaise: 250000, problemDescription: "Screen flickers & no charging" });

  it("fills the template, previews it and links to wa.me with the encoded message", () => {
    renderWithProviders(<WhatsAppComposer job={j} serviceId="101" open onOpenChange={() => undefined} />);
    expect(screen.getByTestId("wa-template-received").getAttribute("aria-selected")).toBe("true");
    const text = (screen.getByTestId("wa-text") as HTMLTextAreaElement).value;
    for (const part of ["Ravi Kumar", "RLR-101", "HP Pavilion 15", "Screen flickers & no charging", "₹2,500", "Rajesh Laptop Repairs", "+91 91824 57516", "Karimnagar"]) expect(text).toContain(part);
    expect(screen.getByTestId("wa-preview").textContent).toContain("Ravi Kumar");
    const href = screen.getByTestId("wa-open").getAttribute("href")!;
    expect(href).toBe(`https://wa.me/919876543210?text=${encodeURIComponent(text)}`);
    expect(screen.getByTestId("wa-open").getAttribute("target")).toBe("_blank");
  });

  it("switches between templates; money messages wait for and use fresh payment amounts", async () => {
    renderWithProviders(<WhatsAppComposer job={j} serviceId="101" open onOpenChange={() => undefined} />);
    const expected = { estimate: "repair estimate", ready: "ready to collect", delivered: "has been delivered", received: "We have successfully received your laptop" };
    for (const [k, phrase] of Object.entries(expected)) {
      fireEvent.click(screen.getByTestId(`wa-template-${k}`));
      expect((screen.getByTestId("wa-text") as HTMLTextAreaElement).value).toContain(phrase);
      await waitFor(() => expect(screen.getByTestId("wa-open").getAttribute("href")).toBeTruthy());
      expect(decodeURIComponent(screen.getByTestId("wa-open").getAttribute("href")!.split("?text=")[1]!)).toContain(phrase);
    }
    fireEvent.click(screen.getByTestId("wa-template-payment"));
    await waitFor(() => expect((screen.getByTestId("wa-text") as HTMLTextAreaElement).value).toContain("₹1,500"));
    expect(state.commands.some((c) => c.name === "getOrderBalance")).toBe(true);
  });

  it("repeated clicks on Open WhatsApp are logged once and show 'opened', never 'delivered'", async () => {
    renderWithProviders(<WhatsAppComposer job={j} serviceId="101" open onOpenChange={() => undefined} />);
    fireEvent.click(screen.getByTestId("wa-open"));
    fireEvent.click(screen.getByTestId("wa-open"));
    fireEvent.click(screen.getByTestId("wa-web"));
    await waitFor(() => expect(screen.getByTestId("wa-opened-status").textContent).toMatch(/WhatsApp was opened/));
    expect(screen.getByTestId("wa-opened-status").textContent).toMatch(/not sent/);
    expect(screen.getByTestId("wa-opened-status").textContent).not.toMatch(/delivered|message sent/i);
    expect(state.commands.filter((c) => c.name === "logWhatsAppOpened")).toHaveLength(1);
  });

  it("uses the owner's saved template and keeps per-customer edits", () => {
    state.settings = { ...(state.settings as object), whatsappTemplates: { received: "Namaste {customerName}, ID {repairId}" } };
    renderWithProviders(<WhatsAppComposer job={j} serviceId="101" open onOpenChange={() => undefined} />);
    const box = screen.getByTestId("wa-text") as HTMLTextAreaElement;
    // The service charges note option is on for "received": it sits above the owner's text.
    expect(box.value).toBe(`${SERVICE_CHARGES_NOTE}\n\nNamaste Ravi Kumar, ID RLR-101`);
    fireEvent.change(box, { target: { value: "Custom text for Ravi" } });
    expect(screen.getByTestId("wa-open").getAttribute("href")).toBe(`https://wa.me/919876543210?text=${encodeURIComponent("Custom text for Ravi")}`);
  });

  it("logs that WhatsApp was opened (not that a message was sent)", async () => {
    renderWithProviders(<WhatsAppComposer job={j} serviceId="101" open onOpenChange={() => undefined} />);
    fireEvent.click(screen.getByTestId("wa-open"));
    await waitFor(() => expect(state.commands).toContainEqual({ name: "logWhatsAppOpened", input: { serviceId: "101", template: "received" } }));
  });

  it("blocks the link for an invalid mobile number", () => {
    renderWithProviders(<WhatsAppComposer job={{ ...j, customerPhone: "+91123" }} serviceId="101" open onOpenChange={() => undefined} />);
    const btn = screen.getByTestId("wa-open");
    expect(btn.getAttribute("href")).toBeNull();
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("wa-phone-status").textContent).toMatch(/isn't a valid 10-digit/);
  });
});
