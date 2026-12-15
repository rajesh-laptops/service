/** Staff dashboard cleanup and the "Order received – payment balance" WhatsApp message (real components). */
import type { ServiceJobDoc } from "@lsc/shared-types";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as ApiClient from "@/lib/api/client";
import { renderWithProviders } from "../setup/render";

const state = vi.hoisted(() => ({
  balance: null as unknown,
  commands: [] as { name: string; input: unknown }[],
  role: "staff" as "staff" | "admin",
}));

vi.mock("@/features/auth/auth-provider", () => ({ useAuth: () => ({ profile: { uid: "s1", role: state.role, permissions: ["services.view", "services.create", "invoices.create"], displayName: "TEST – Claude – delete me" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/staff/dashboard" }));
vi.mock("@/lib/data/firestore-hooks", () => ({
  useLiveCollection: () => ({ status: "success", data: [] }),
  useStaffProfiles: () => ({ status: "success", data: [] }), useLiveDoc: () => ({ status: "success", data: null }),
}));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof ApiClient>()),
  runCommand: vi.fn(async (name: string, input: unknown) => {
    state.commands.push({ name, input });
    if (name === "getOrderBalance") return { ok: true, data: state.balance };
    return { ok: true, data: {} };
  }),
}));

import { WhatsAppComposer } from "@/features/repairs/whatsapp";
import { StaffDashboard } from "@/features/staff/portal";

const job = {
  id: "j1",
  code: "SRV-1",
  repairId: "RLR-101",
  customerName: "Ravi Kumar",
  customerPhone: "+919876543210",
  laptop: { brand: "HP", model: "Pavilion 15", serialNumber: null },
  problemDescription: "Screen replacement",
  problems: [],
  status: "REPAIR_IN_PROGRESS",
  estimatedAmountPaise: 999_900, // an old estimate on screen — must NOT be what gets sent
  finance: { chargesTotalPaise: 0, netPaidPaise: 0, invoiceId: null, invoiceCode: null },
} as unknown as ServiceJobDoc;

beforeEach(() => {
  state.commands = [];
  state.role = "staff";
  state.balance = { source: "invoice", totalPaise: 1_000_000, receivedPaise: 250_000, balancePaise: 750_000, expectedDelivery: "2026-12-20", checkedAtMs: 1 };
});

describe("staff dashboard", () => {
  it("has no Urgent & Overdue, New Assignments, Notifications or My Jobs; has a Customers card", () => {
    renderWithProviders(<StaffDashboard />);
    for (const gone of [/urgent/i, /overdue/i, /new assignments/i, /^notifications$/i, /my jobs/i]) expect(screen.queryByText(gone)).toBeNull();
    expect(screen.getByTestId("staff-customers").getAttribute("href")).toBe("/staff/customers");
  });

  it("shows the same Invoices card as the admin dashboard, opening the full invoice module", () => {
    renderWithProviders(<StaffDashboard />);
    const card = screen.getByTestId("dashboard-card-invoices");
    expect(card.getAttribute("href")).toBe("/staff/invoices");
    expect(card.textContent).toContain("Invoices");
    // Only once on the page (no duplicate small tile).
    expect(screen.getAllByTestId("dashboard-card-invoices")).toHaveLength(1);
  });
});

describe("Order received – payment balance message", () => {
  it("is offered (the three removed templates are gone) and uses fresh amounts from the payment records", async () => {
    renderWithProviders(<WhatsAppComposer job={job} serviceId="j1" open onOpenChange={() => undefined} />);
    for (const k of ["diagnosis", "repairing", "repaired"]) expect(screen.queryByTestId(`wa-template-${k}`)).toBeNull();
    // Repair in progress → this template is picked automatically.
    expect(screen.getByTestId("wa-template-order_balance").getAttribute("aria-selected")).toBe("true");
    await waitFor(() => expect((screen.getByTestId("wa-text") as HTMLTextAreaElement).value).toContain("Remaining Balance: ₹7,500"));
    const text = (screen.getByTestId("wa-text") as HTMLTextAreaElement).value;
    expect(text).toContain("Hello Ravi Kumar,");
    expect(text).toContain("Order ID: RLR-101");
    expect(text).toContain("Total Amount: ₹10,000");
    expect(text).toContain("Advance Paid: ₹2,500");
    expect(text).toContain("Expected Delivery: 20 Dec 2026");
    expect(text).not.toContain("9,999");
    expect(screen.getByTestId("wa-preview").textContent).toContain("Remaining Balance: ₹7,500");
    expect(decodeURIComponent(screen.getByTestId("wa-open").getAttribute("href")!)).toContain("Remaining Balance: ₹7,500");
    expect(state.commands.filter((c) => c.name === "getOrderBalance")).toHaveLength(1);
    // Refresh re-reads the records (e.g. after a payment was just taken).
    state.balance = { source: "invoice", totalPaise: 1_000_000, receivedPaise: 1_000_000, balancePaise: 0, expectedDelivery: null, checkedAtMs: 2 };
    fireEvent.click(screen.getByTestId("wa-balance-refresh"));
    await waitFor(() => expect((screen.getByTestId("wa-text") as HTMLTextAreaElement).value).toContain("Remaining Balance: ₹0"));
  });

  it("cannot be sent while there is no order amount yet", async () => {
    state.balance = { source: "none", totalPaise: 0, receivedPaise: 0, balancePaise: 0, expectedDelivery: null, checkedAtMs: 1 };
    renderWithProviders(<WhatsAppComposer job={job} serviceId="j1" open onOpenChange={() => undefined} initialTemplate="order_balance" />);
    await waitFor(() => expect(screen.getByTestId("wa-balance-status").textContent).toMatch(/No order amount yet/));
    expect(screen.getByTestId("wa-open").hasAttribute("disabled")).toBe(true);
  });
});
