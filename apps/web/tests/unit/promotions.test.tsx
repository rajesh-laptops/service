import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LAPTOP_PROMO_TEMPLATE, laptopPromoVariables, renderPromoMessage, type LaptopForPromo } from "@lsc/business-rules";
import type * as ApiClient from "@/lib/api/client";
import { renderWithProviders } from "../setup/render";

const state = vi.hoisted(() => ({ calls: [] as { name: string; input: unknown }[] }));
vi.mock("@/features/auth/auth-provider", () => ({ useAuth: () => ({ profile: { uid: "admin1", role: "admin", permissions: [] } }) }));
vi.mock("@/lib/data/firestore-hooks", () => ({ useLiveCollection: () => ({ status: "success", data: [] }), useStaffProfiles: () => ({ status: "success", data: [] }), useLiveDoc: () => ({ status: "success", data: null }) }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof ApiClient>()),
  runCommand: vi.fn(async (name: string, input: unknown) => {
    state.calls.push({ name, input });
    return { ok: true, data: { recipients: [
      { id: "c1", name: "Anil Rao", phone: "9876500001", consent: "granted" },
      { id: "c2", name: "Sita Devi", phone: "9876500002", consent: "granted" },
    ] } };
  }),
}));

import { PromoShareDialog } from "@/features/offers/promo-share";

const laptop: LaptopForPromo = {
  title: "Dell Latitude 5420",
  slug: "dell-latitude-5420",
  condition: "excellent",
  pricePaise: 3200000,
  originalPricePaise: 3800000,
  priceNegotiable: true,
  images: ["https://firebasestorage.googleapis.com/v0/b/x/o/dealer%2Fa.jpg?alt=media"],
  specifications: { processorBrand: "Intel", processorModel: "Core i5-1145G7", ramGb: 16, storageType: "ssd", storageGb: 512, displaySizeInches: 14 },
  warranty: { available: true, durationMonths: 3, description: null },
};
const shop = { shopName: "Rajesh Laptop Repairs", shopPhone: "+91 91824 57516", shopAddress: "Karimnagar", mapLink: "https://maps.example/x", siteUrl: "https://laptoprefix.in/" };

describe("laptop promotion message", () => {
  it("includes specs, price, warranty, photo, page link and contact", () => {
    const m = renderPromoMessage(DEFAULT_LAPTOP_PROMO_TEMPLATE, laptopPromoVariables(laptop, shop));
    for (const part of ["Dell Latitude 5420", "Intel Core i5-1145G7", "16GB RAM", "512GB SSD", '14" display', "Excellent", "₹32,000", "₹38,000", "negotiable", "3 months", laptop.images![0]!, "https://laptoprefix.in/laptops/dell-latitude-5420", "+91 91824 57516", "Karimnagar"]) {
      expect(m).toContain(part);
    }
    expect(m).not.toMatch(/\{\w+\}|undefined|null/);
  });
  it("drops lines for missing warranty, photo or map", () => {
    const m = renderPromoMessage(DEFAULT_LAPTOP_PROMO_TEMPLATE, laptopPromoVariables({ ...laptop, images: [], warranty: null, originalPricePaise: null }, { ...shop, mapLink: "" }));
    expect(m).not.toMatch(/^\s*(📷|🗺️|✅)\s*$/m);
    expect(m).not.toMatch(/\n{3,}/);
    expect(m).toContain("₹32,000");
  });
});

describe("Share to all customers (one by one)", () => {
  beforeEach(() => {
    state.calls = [];
    localStorage.clear();
  });

  it("lists eligible customers and opens each chat in turn, remembering progress", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    renderWithProviders(<PromoShareDialog title="Promote" subtitle="Dell" message="Big offer!" progressKey="laptop-x" onClose={() => undefined} />);
    await waitFor(() => expect(state.calls).toContainEqual({ name: "listPromotionRecipients", input: { consentedOnly: true } }));
    expect(await screen.findByText("Opened 0 of 2")).toBeTruthy();

    fireEvent.click(screen.getByTestId("promo-next"));
    expect(open).toHaveBeenCalledWith(`https://wa.me/919876500001?text=${encodeURIComponent("Hello Anil,\n\nBig offer!")}`, "_blank", "noopener,noreferrer");
    expect(await screen.findByText("Opened 1 of 2")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("promo-progress:laptop-x")!)).toEqual(["c1"]);

    fireEvent.click(screen.getByTestId("promo-next"));
    expect(open).toHaveBeenLastCalledWith(`https://wa.me/919876500002?text=${encodeURIComponent("Hello Sita,\n\nBig offer!")}`, "_blank", "noopener,noreferrer");
    expect(await screen.findByText(/opened WhatsApp for every customer/)).toBeTruthy();
    // Rows say "Opened" — never "Sent" or "Delivered".
    expect(screen.getAllByText("Opened")).toHaveLength(2);
    expect(screen.queryByText(/^(Sent|Delivered)$/i)).toBeNull();
    open.mockRestore();
  });

  it("shares to a group, broadcast list or Status without a number", () => {
    renderWithProviders(<PromoShareDialog title="Promote" subtitle="Dell" message="Big offer!" progressKey="laptop-y" onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId("promo-mode-group"));
    expect(screen.getByTestId("promo-group-app").getAttribute("href")).toBe(`https://wa.me/?text=${encodeURIComponent("Big offer!")}`);
  });
});
