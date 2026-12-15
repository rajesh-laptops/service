/**
 * Invoice form (admin/staff): multiple products, live totals, validation, and the
 * Download / Print / WhatsApp buttons after saving. Auth and the command API are replaced.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as ApiClient from "@/lib/api/client";
import { renderWithProviders } from "../setup/render";

const state = vi.hoisted(() => ({
  commands: [] as { name: string; input: Record<string, unknown> }[],
  profile: { uid: "staff1", role: "staff", permissions: ["invoices.create"], displayName: "TEST – Claude – delete me" } as Record<string, unknown>,
  createResponse: {
    whatsappDelivery: {
      status: "sent",
      templateName: "invoice_generated",
      templateLanguage: "en",
      messageId: "wamid.UI_123",
      attempts: 1,
      lastError: null,
    },
  } as Record<string, unknown>,
  retryResponse: {
    invoiceId: "inv1",
    whatsappDelivery: {
      status: "sent",
      templateName: "invoice_generated",
      templateLanguage: "en",
      messageId: "wamid.RETRY_UI",
      attempts: 2,
      lastError: null,
    },
  } as Record<string, unknown>,
}));
vi.mock("@/features/auth/auth-provider", () => ({ useAuth: () => ({ profile: state.profile }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/staff/invoices/new" }));
vi.mock("@/lib/data/firestore-hooks", () => ({
  useLiveCollection: () => ({ status: "success", data: [] }),
  useStaffProfiles: () => ({ status: "success", data: [] }), useLiveDoc: () => ({ status: "success", data: null }),
}));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof ApiClient>()),
  runCommand: vi.fn(async (name: string, input: Record<string, unknown>) => {
    state.commands.push({ name, input });
    if (name === "retryInvoiceWhatsApp") {
      return { ok: true, data: state.retryResponse };
    }
    if (name === "listInvoices") {
      return {
        ok: true,
        data: {
          scope: "all",
          invoices: [
            {
              id: "inv1",
              code: "INV-2026-0007",
              kind: "manual",
              status: "issued",
              customerName: "Kiran Kumar",
              customerPhone: "+919876543210",
              itemCount: 1,
              firstItem: "Motherboard IC repair",
              items: [{ productName: "Motherboard IC repair", brand: "", model: null, quantity: 1, unitPricePaise: 250_000, discountPaise: 0, grossPaise: 250_000, amountPaise: 250_000 }],
              subtotalPaise: 250_000,
              discountPaise: 0,
              taxableValuePaise: 250_000,
              gstRateBps: 0,
              cgstPaise: 0,
              sgstPaise: 0,
              taxPaise: 0,
              totalPaise: 250_000,
              paidPaise: 250_000,
              balancePaise: 0,
              paymentStatus: "paid",
              paymentMethod: "upi",
              notes: null,
              serviceId: null,
              repairId: null,
              saleCode: null,
              createdBy: "Rajesh",
              issuedAtMs: Date.now(),
              shareToken: "tok_abcdefghijklmnopqrstuvwxyz",
              whatsappDelivery: { status: "sent", templateName: "invoice_generated" },
            },
          ],
        },
      };
    }
    if (name === "updateInvoice") {
      return { ok: true, data: { invoiceId: input.invoiceId, code: "INV-2026-0007", totalPaise: 300_000 } };
    }
    return {
      ok: true,
      data: {
        invoiceId: "inv1",
        code: "INV-2026-0007",
        totalPaise: 436_482,
        customerName: input.customerName,
        customerPhone: "+919876543210",
        shareToken: "tok_abcdefghijklmnopqrstuvwxyz",
        duplicate: false,
        ...state.createResponse,
      },
    };
  }),
}));

import { AdminDashboard } from "@/features/admin/dashboard";
import { InvoiceBuilderPage, InvoiceHistory, invoiceWhatsappHref, normalizeIndianMobile, rupeesToPaise } from "@/features/invoices/invoices";
import { RepairDashboard } from "@/features/repairs/dashboard";

const type = (el: HTMLElement, v: string) => fireEvent.change(el, { target: { value: v } });

beforeEach(() => {
  state.commands = [];
  state.profile = { uid: "staff1", role: "staff", permissions: ["invoices.create"], displayName: "TEST – Claude – delete me" };
});

describe("invoice form", () => {
  it("parses rupee amounts safely", () => {
    expect(rupeesToPaise("1,499.50")).toBe(149_950);
    expect(rupeesToPaise("")).toBe(0);
    expect(rupeesToPaise("12.345")).toBeNaN();
    expect(rupeesToPaise("abc")).toBeNaN();
  });

  it("builds a two-product GST invoice, sends items (not totals) to the server, then offers Download, Print and WhatsApp", async () => {
    renderWithProviders(<InvoiceBuilderPage historyHref="/staff/invoices" />);
    type(screen.getByTestId("invoice-customer-name"), "TEST – Claude – delete me");
    type(screen.getByTestId("invoice-customer-phone"), "98765 43210");
    const first = screen.getByTestId("invoice-item-0");
    type(within(first).getByLabelText(/Product name/), "Laptop charger 65W");
    type(within(first).getByLabelText(/Brand/), "Dell");
    type(within(first).getByLabelText(/Qty/), "2");
    type(within(first).getByLabelText(/Unit price/), "1500");
    type(within(first).getByLabelText(/Discount/), "100");
    fireEvent.click(screen.getByTestId("invoice-add-item"));
    const second = screen.getByTestId("invoice-item-1");
    type(within(second).getByLabelText(/Product name/), "Wireless mouse");
    type(within(second).getByLabelText(/Brand/), "Logitech");
    type(within(second).getByLabelText(/Unit price/), "799");
    fireEvent.change(screen.getByTestId("invoice-gst"), { target: { value: "1800" } });

    const totals = screen.getByTestId("invoice-totals");
    expect(totals).toHaveTextContent("3,699.00"); // taxable value
    expect(totals).toHaveTextContent("4,364.82"); // total incl. 18% GST

    fireEvent.click(screen.getByTestId("invoice-submit"));
    await waitFor(() => expect(screen.getByTestId("invoice-issued")).toBeInTheDocument());
    const call = state.commands.find((c) => c.name === "createInvoice")!;
    expect(call.input).toMatchObject({ customerPhone: "9876543210", gstRateBps: 1800, paymentStatus: "paid", items: [{ productName: "Laptop charger 65W", brand: "Dell", quantity: 2, unitPricePaise: 150_000, discountPaise: 10_000 }, { productName: "Wireless mouse", brand: "Logitech", quantity: 1, unitPricePaise: 79_900, discountPaise: 0 }] });
    expect(call.input).not.toHaveProperty("totalPaise");
    expect(typeof call.input.clientRequestId).toBe("string");

    expect(screen.getByTestId("invoice-download")).toHaveAttribute("href", "/api/product-invoices/inv1?download=1");
    expect(screen.getByTestId("invoice-print")).toHaveAttribute("href", "/api/product-invoices/inv1");
    const wa = screen.getByTestId("invoice-whatsapp").getAttribute("href")!;
    expect(wa).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(decodeURIComponent(wa)).toContain("/api/i/inv1/tok_abcdefghijklmnopqrstuvwxyz");
    expect(decodeURIComponent(wa)).toContain("INV-2026-0007");
  });

  it("shows field errors and does not submit when required fields are missing (while keeping brand/model/discount optional)", async () => {
    renderWithProviders(<InvoiceBuilderPage historyHref="/staff/invoices" />);
    fireEvent.click(screen.getByTestId("invoice-submit"));
    expect(await screen.findByText("Enter the customer's name.")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid 10-digit mobile number.")).toBeInTheDocument();
    expect(screen.getByText("Required")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid price")).toBeInTheDocument();
    expect(state.commands).toHaveLength(0);
  });

  it("allows saving a repair charge invoice without brand/model and supports draft preview", async () => {
    expect(normalizeIndianMobile("098765 43210")).toBe("9876543210");
    expect(normalizeIndianMobile("+91 (98765)-43210")).toBe("9876543210");
    expect(normalizeIndianMobile("12345")).toBeNull();

    renderWithProviders(<InvoiceBuilderPage historyHref="/admin/invoices" />);
    type(screen.getByTestId("invoice-customer-name"), "Kiran Kumar");
    type(screen.getByTestId("invoice-customer-phone"), "098765 43210");
    const first = screen.getByTestId("invoice-item-0");
    type(within(first).getByLabelText(/Product name/), "Motherboard IC repair");
    type(within(first).getByLabelText(/Unit price/), "2500");

    fireEvent.click(screen.getByTestId("invoice-preview-draft"));
    expect(await screen.findByTestId("invoice-preview-dialog")).toHaveTextContent("Motherboard IC repair");
    expect(screen.getByTestId("invoice-preview-dialog")).toHaveTextContent("2,500.00");

    fireEvent.click(screen.getByTestId("invoice-submit"));
    await waitFor(() => expect(screen.getByTestId("invoice-issued")).toBeInTheDocument());
    expect(state.commands[0]?.input).toMatchObject({
      customerName: "Kiran Kumar",
      customerPhone: "9876543210",
      items: [{ productName: "Motherboard IC repair", brand: "", quantity: 1, unitPricePaise: 250_000, discountPaise: 0 }],
    });
  });

  it("asks for the amount received on a partial payment", async () => {
    renderWithProviders(<InvoiceBuilderPage historyHref="/staff/invoices" />);
    type(screen.getByTestId("invoice-customer-name"), "TEST – Claude – delete me");
    type(screen.getByTestId("invoice-customer-phone"), "9876543210");
    const first = screen.getByTestId("invoice-item-0");
    type(within(first).getByLabelText(/Product name/), "SSD 512GB");
    type(within(first).getByLabelText(/Brand/), "Samsung");
    type(within(first).getByLabelText(/Unit price/), "3000");
    fireEvent.change(screen.getByTestId("invoice-payment-status"), { target: { value: "partial" } });
    type(screen.getByTestId("invoice-paid"), "3000");
    fireEvent.click(screen.getByTestId("invoice-submit"));
    expect(await screen.findByText(/less than the total/)).toBeInTheDocument();
    expect(state.commands).toHaveLength(0);
    type(screen.getByTestId("invoice-paid"), "1000");
    fireEvent.click(screen.getByTestId("invoice-submit"));
    await waitFor(() => expect(state.commands[0]?.input).toMatchObject({ paymentStatus: "partial", paidPaise: 100_000 }));
  });

  it("staff without invoice permission see a message, not the form", () => {
    state.profile = { uid: "s2", role: "staff", permissions: [], displayName: "x" };
    renderWithProviders(<InvoiceBuilderPage historyHref="/staff/invoices" />);
    expect(screen.queryByTestId("invoice-form")).toBeNull();
    expect(screen.getByText(/do not have permission/)).toBeInTheDocument();
  });

  it("WhatsApp link handles +91 numbers", () => {
    const href = invoiceWhatsappHref({ customerName: "A", customerPhone: "+919123456789", code: "INV-1", totalPaise: 100, invoiceId: "i", shareToken: "t" });
    expect(href.startsWith("https://wa.me/919123456789?text=")).toBe(true);
  });

  it("renders the Invoice button beside Register a laptop on RepairDashboard only when permitted", () => {
    state.profile = { uid: "staff1", role: "staff", permissions: ["services.create", "invoices.create"], displayName: "Staff" };
    const { unmount } = renderWithProviders(<RepairDashboard basePath="/staff/job-details" newHref="/staff/repair/new" />);
    expect(screen.getByTestId("repair-dashboard-invoice")).toHaveAttribute("href", "/staff/invoices/new");
    expect(screen.getByTestId("walk-in")).toHaveAttribute("href", "/staff/repair/new");
    unmount();

    state.profile = { uid: "staff2", role: "staff", permissions: ["services.create"], displayName: "Tech" };
    renderWithProviders(<RepairDashboard basePath="/admin/services" newHref="/admin/services/new" />);
    expect(screen.queryByTestId("repair-dashboard-invoice")).toBeNull();
    expect(screen.getByTestId("walk-in")).toHaveAttribute("href", "/admin/services/new");
  });

  it("SellLaptopModal pre-fills listed price, submits recordRefurbishedSale and stays open with invoice/WhatsApp panel", async () => {
    const { SellLaptopModal } = await import("@/features/invoices/invoices");
    const onSold = vi.fn();
    const { rerender } = renderWithProviders(
      <SellLaptopModal
        listing={{ id: "ref1", title: "Lenovo ThinkPad T480", brand: "Lenovo", model: "T480", pricePaise: 2_500_000, discountPaise: 200_000, warrantyMonths: 6, status: "available" }}
        onClose={vi.fn()}
        onSold={onSold}
      />,
    );
    expect(screen.getByTestId("sell-price")).toHaveValue("23000.00");
    type(screen.getByTestId("sell-customer-name"), "Kiran Rao");
    type(screen.getByTestId("sell-customer-phone"), "9876543210");
    fireEvent.click(screen.getByTestId("sell-submit"));
    await waitFor(() => expect(state.commands.some((c) => c.name === "recordRefurbishedSale")).toBe(true));
    expect(onSold).toHaveBeenCalled();

    // Even when live Firestore snapshot flips listing.status -> "sold", the confirmation panel remains visible
    rerender(
      <SellLaptopModal
        listing={{ id: "ref1", title: "Lenovo ThinkPad T480", brand: "Lenovo", model: "T480", pricePaise: 2_500_000, discountPaise: 200_000, warrantyMonths: 6, status: "sold" }}
        onClose={vi.fn()}
        onSold={onSold}
      />,
    );
    expect(await screen.findByTestId("invoice-issued")).toBeInTheDocument();
    expect(screen.getByTestId("invoice-whatsapp").getAttribute("href")).toMatch(/^https:\/\/wa\.me\//);
    expect(screen.getByTestId("invoice-download")).toBeInTheDocument();
  });

  it("AdminDashboard shows the core cards, most-used first, with correct links", () => {
    state.profile = { uid: "admin1", role: "admin", permissions: [], displayName: "Rajesh" };
    renderWithProviders(<AdminDashboard />);
    const grid = screen.getByTestId("admin-dashboard-cards");
    const links = within(grid).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/admin/services",
      "/admin/bookings",
      "/admin/invoices",
      "/admin/refurbished",
      "/admin/staff",
      "/admin/dealers",
      "/admin/attendance",
      "/admin/customers",
      "/admin/whatsapp",
    ]);
    for (const title of ["All repairs", "Bookings", "Invoices", "Refurbished", "Staff", "Dealers", "Attendance", "Customers", "WhatsApp"]) {
      expect(within(grid).getByText(title)).toBeInTheDocument();
    }
    // The floating "+ Add Repair" button opens the repair registration form.
    expect(screen.getByTestId("fab-add-repair").getAttribute("href")).toBe("/admin/services/new");
  });

  it("InvoiceHistory supports previewing and editing a saved manual invoice", async () => {
    state.profile = { uid: "admin1", role: "admin", permissions: [], displayName: "Rajesh" };
    renderWithProviders(<InvoiceHistory newHref="/admin/invoices/new" embedded />);
    await waitFor(() => expect(screen.getAllByTestId("invoice-preview-inv1").length).toBeGreaterThanOrEqual(1));

    // Preview dialog opens with line item details
    fireEvent.click(screen.getAllByTestId("invoice-preview-inv1")[0]!);
    expect(await screen.findByTestId("invoice-preview-dialog")).toHaveTextContent("INV-2026-0007");
    expect(screen.getByTestId("invoice-preview-dialog")).toHaveTextContent("Motherboard IC repair");

    // Edit dialog opens, updates customer name, and submits updateInvoice
    fireEvent.click(screen.getAllByTestId("invoice-edit-inv1")[0]!);
    const nameInput = await screen.findByTestId("edit-invoice-customer-name");
    type(nameInput, "Kiran Rao");
    fireEvent.click(screen.getByTestId("edit-invoice-save"));
    await waitFor(() =>
      expect(state.commands.some((c) => c.name === "updateInvoice" && c.input.invoiceId === "inv1" && c.input.customerName === "Kiran Rao")).toBe(true),
    );
  });
});


describe("staff invoice module (form + history)", () => {
  it("sends address, laptop details, due date and line types; due date only when not fully paid", async () => {
    renderWithProviders(<InvoiceBuilderPage historyHref="/staff/invoices" />);
    type(screen.getByTestId("invoice-customer-name"), "TEST – Claude – delete me");
    type(screen.getByTestId("invoice-customer-phone"), "9876543210");
    type(screen.getByTestId("invoice-customer-address"), "Mukarampura, Karimnagar");
    type(screen.getByTestId("invoice-device"), "HP Pavilion 15");
    const item = screen.getByTestId("invoice-item-0");
    type(within(item).getByPlaceholderText(/Screen replacement/), "Screen replacement");
    fireEvent.change(within(item).getByTestId("invoice-item-type"), { target: { value: "service" } });
    type(within(item).getByPlaceholderText("0.00"), "4500");
    expect(screen.queryByTestId("invoice-due-date")).toBeNull(); // default "Paid"
    fireEvent.change(screen.getByTestId("invoice-payment-status"), { target: { value: "unpaid" } });
    type(screen.getByTestId("invoice-due-date"), "2026-12-31");
    fireEvent.click(screen.getByTestId("invoice-submit"));
    await waitFor(() => expect(state.commands.some((c) => c.name === "createInvoice")).toBe(true));
    const sent = state.commands.find((c) => c.name === "createInvoice")!.input;
    expect(sent).toMatchObject({ customerAddress: "Mukarampura, Karimnagar", deviceDetails: "HP Pavilion 15", dueDate: "2026-12-31", paymentStatus: "unpaid" });
    expect((sent.items as { itemType: string }[])[0]!.itemType).toBe("service");
  });

  it("history: Overdue filter, date filter, and clicking a customer shows only their invoices", async () => {
    renderWithProviders(<InvoiceHistory newHref="/staff/invoices/new" />);
    await screen.findByTestId("invoice-row-inv1");
    expect(screen.getByRole("button", { name: /Overdue \(0\)/ })).toBeTruthy();
    fireEvent.click(screen.getByTestId("invoice-customer-inv1"));
    expect((screen.getByLabelText("Search invoices") as HTMLInputElement).value).toBe("9876543210");
    expect(screen.getByTestId("invoice-row-inv1")).toBeTruthy();
    type(screen.getByTestId("invoice-filter-from"), "2099-01-01");
    expect(screen.queryByTestId("invoice-row-inv1")).toBeNull();
  });
});
