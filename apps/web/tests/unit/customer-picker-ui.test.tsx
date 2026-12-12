/** Customer search box used when registering a repair or creating an invoice. */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { CustomerPicker, type PickedCustomer } from "@/features/customers/customer-picker";
import { renderWithProviders } from "../setup/render";

const calls: { name: string; input: unknown }[] = [];
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<object>()),
  runCommand: async (name: string, input: unknown) => {
    calls.push({ name, input });
    if (name === "searchCustomers") return { ok: true, data: { customers: [{ id: "c1", code: "CUS-1001", name: "TEST – Claude – delete me", phone: "+919876543210", repairs: 2 }] } };
    if (name === "getCustomerHistory") return { ok: true, data: { customer: {}, repairs: [{ serviceId: "j1", repairId: "RLR-101", laptop: "HP Pavilion", status: "DELIVERED", atMs: 1 }], invoices: [], invoiceBalancePaise: 0 } };
    return { ok: true, data: {} };
  },
}));

function Harness() {
  const [picked, setPicked] = useState<PickedCustomer | null>(null);
  return <CustomerPicker picked={picked} onPick={setPicked} />;
}

describe("CustomerPicker", () => {
  it("searches after typing, shows the match, and picking it shows earlier repairs", async () => {
    renderWithProviders(<Harness />);
    fireEvent.change(screen.getByTestId("customer-search"), { target: { value: "98765" } });
    await waitFor(() => expect(screen.getByTestId("customer-results")).toBeInTheDocument(), { timeout: 2000 });
    expect(calls.find((c) => c.name === "searchCustomers")?.input).toEqual({ q: "98765" });
    fireEvent.click(screen.getByText("TEST – Claude – delete me"));
    expect(await screen.findByTestId("customer-picked")).toBeInTheDocument();
    expect(await screen.findByText("RLR-101")).toBeInTheDocument();
  });

  it("does not search for 1 letter or fewer than 4 digits", async () => {
    calls.length = 0;
    renderWithProviders(<Harness />);
    fireEvent.change(screen.getByTestId("customer-search"), { target: { value: "987" } });
    await new Promise((r) => setTimeout(r, 500));
    expect(calls.filter((c) => c.name === "searchCustomers")).toHaveLength(0);
  });
});
