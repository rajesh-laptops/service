/**
 * Refurbished laptops end to end: admin adds a laptop → uploads photos → saves → the public
 * catalogue returns it → the landing-page card shows the exact uploaded photo. The server modules
 * run for real against an in-memory Firestore.
 */
import { refurbishedListingSchema } from "@lsc/validation";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "../setup/fake-firestore";

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("../../../../packages/server/src/firebase", async (orig) => ({ ...(await orig<object>()), db: () => h.db, isAdminConfigured: () => true }));
// Only the sign-in check is stubbed (token → this admin); role/permission/status checks run for real.
vi.mock("../../../../packages/server/src/modules/users", async (orig) => ({
  ...(await orig<object>()),
  verifyIdTokenStrict: async () => ({ uid: "admin1" }),
  loadCaller: async () => ({ uid: "admin1", role: "admin", displayName: "TEST – Claude – delete me", permissions: [], status: "active" }),
}));

import { executeCommand, getPublicRefurbished, listPublicRefurbished } from "@lsc/server";
import { RefurbishedGrid, refurbishedImageUrl } from "@/features/public/business";
import { invalidatePublicCache } from "@/lib/public/cache";
import { renderWithProviders } from "../setup/render";

const PHOTO = "https://firebasestorage.googleapis.com/v0/b/rajesh-laptop-service.firebasestorage.app/o/refurbished%2Fk1%2F1-abc-front.jpg?alt=media&token=t1";
const PHOTO2 = "https://firebasestorage.googleapis.com/v0/b/rajesh-laptop-service.firebasestorage.app/o/refurbished%2Fk1%2F2-def-keyboard.jpg?alt=media&token=t2";

async function asAdmin(command: string, input: unknown) {
  return executeCommand(command, input, { idToken: "test-token", requestId: "test", ip: "127.0.0.1", processNotifications: false });
}

beforeEach(() => {
  h.db = new FakeDb();
  invalidatePublicCache();
});

describe("refurbished laptops: admin → website", () => {
  const listing = { title: "TEST – Claude – delete me ThinkPad T480", brand: "Lenovo", model: "T480", processor: "Intel i5-8350U", ramGb: 16, storage: "512 GB SSD", display: '14" FHD', grade: "A", status: "available", pricePaise: 2_499_900, discountPaise: 200_000, warrantyMonths: 6, conditionNotes: "Minor scratches on lid", images: [PHOTO, PHOTO2] };

  it("saves the uploaded photo links and details, and the website shows them", async () => {
    const { listingId } = (await asAdmin("upsertRefurbishedListing", listing)) as { listingId: string };
    const saved = h.db.all("refurbishedListings")[0]!;
    expect(saved).toMatchObject({ id: listingId, images: [PHOTO, PHOTO2], pricePaise: 2_499_900, discountPaise: 200_000, status: "available", deleted: false });
    expect(h.db.all("auditLogs").some((a) => a.action === "refurbished.create")).toBe(true);

    const items = await listPublicRefurbished();
    expect(items).toHaveLength(1);
    expect(items[0]!.images).toEqual([PHOTO, PHOTO2]);

    renderWithProviders(<RefurbishedGrid items={items} bucket="rajesh-laptop-service.firebasestorage.app" whatsapp="+919182457516" />);
    const card = screen.getByTestId("refurb-card");
    // The exact uploaded link — not wrapped in a second Firebase URL (the old bug).
    expect(within(card).getByRole("img")).toHaveAttribute("src", PHOTO);
    expect(within(card).getByTestId("refurb-availability")).toHaveTextContent("Available");
    expect(within(card).getByText("Lenovo · T480")).toBeInTheDocument();
    expect(within(card).getByText("Intel i5-8350U")).toBeInTheDocument();
    expect(within(card).getByText("16 GB RAM · 512 GB SSD")).toBeInTheDocument();
    expect(within(card).getByText(/6-month warranty/i)).toBeInTheDocument();
    expect(within(card).getByTestId("refurb-price")).toHaveTextContent("22,999");
    expect(within(card).getByText(/Original:/)).toBeInTheDocument();
    expect(within(card).getByText(/8% off/)).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "View details" })).toHaveAttribute("href", `/refurbished/${listingId}`);
    expect(within(card).getByRole("link", { name: /Enquire on WhatsApp/i })).toHaveAttribute("href", expect.stringContaining("wa.me/919182457516"));
    expect(await getPublicRefurbished(listingId)).toMatchObject({ title: listing.title, images: [PHOTO, PHOTO2] });
  });

  it("places Quality Refurbished Laptops as Section 2 immediately after Hero on landing page and removes sold units", async () => {
    const { listingId } = (await asAdmin("upsertRefurbishedListing", listing)) as { listingId: string };
    await asAdmin("upsertRefurbishedListing", { ...listing, title: "Sold Laptop Should Hide", status: "sold" });
    const { default: HomePage } = await import("@/app/(public)/page");
    const jsx = await HomePage();
    renderWithProviders(jsx);

    const refurbSection = screen.getByTestId("landing-refurbished-section");
    const reviewsSection = screen.getByTestId("landing-google-reviews-section");
    expect(within(refurbSection).getByRole("heading", { level: 2, name: "Quality Refurbished Laptops" })).toBeInTheDocument();
    expect(within(refurbSection).getByText(listing.title)).toBeInTheDocument();
    expect(within(refurbSection).queryByText("Sold Laptop Should Hide")).toBeNull();
    // Hero <section> -> Section 2 (Refurbished) -> Section 3 (Google Reviews)
    const sections = Array.from(document.querySelectorAll("section"));
    const refurbIdx = sections.indexOf(refurbSection as HTMLElement);
    const reviewsIdx = sections.indexOf(reviewsSection as HTMLElement);
    expect(refurbIdx).toBe(1);
    expect(reviewsIdx).toBe(2);

    // Mark the listing sold -> automatically disappears from landing page data
    await asAdmin("upsertRefurbishedListing", { ...listing, listingId, status: "sold" });
    expect(await listPublicRefurbished()).toEqual([]);
  });

  it("only available laptops appear publicly; sold, hidden and deleted do not", async () => {
    const a = (await asAdmin("upsertRefurbishedListing", listing)) as { listingId: string };
    await asAdmin("upsertRefurbishedListing", { ...listing, title: "TEST – Claude – delete me sold", status: "sold" });
    await asAdmin("upsertRefurbishedListing", { ...listing, title: "TEST – Claude – delete me hidden", status: "hidden" });
    await asAdmin("upsertRefurbishedListing", { ...listing, title: "TEST – Claude – delete me reserved", status: "reserved" });
    expect((await listPublicRefurbished()).map((x) => x.title)).toEqual([listing.title]);
    await asAdmin("deleteRefurbishedListing", { listingId: a.listingId });
    expect(await listPublicRefurbished()).toEqual([]);
    expect(await getPublicRefurbished(a.listingId)).toBeNull();
    // kept for history
    expect(h.db.all("refurbishedListings").find((x) => x.id === a.listingId)).toMatchObject({ deleted: true });
  });

  it("editing keeps photos and updates the website", async () => {
    const { listingId } = (await asAdmin("upsertRefurbishedListing", listing)) as { listingId: string };
    await asAdmin("upsertRefurbishedListing", { ...listing, listingId, images: [PHOTO2], pricePaise: 2_299_900, discountPaise: 0 });
    const [item] = await listPublicRefurbished();
    expect(item).toMatchObject({ images: [PHOTO2], pricePaise: 2_299_900, discountPaise: 0 });
  });

  it("validates images and discount", () => {
    expect(refurbishedListingSchema.safeParse({ ...listing, images: ["https://evil.example/x.jpg"] }).success).toBe(false);
    expect(refurbishedListingSchema.safeParse({ ...listing, images: ["https://firebasestorage.googleapis.com/v0/b/b/o/profiles%2Fu%2Fx.jpg?alt=media"] }).success).toBe(false);
    expect(refurbishedListingSchema.safeParse({ ...listing, images: Array(9).fill(PHOTO) }).success).toBe(false);
    expect(refurbishedListingSchema.safeParse({ ...listing, discountPaise: listing.pricePaise }).success).toBe(false);
    expect(refurbishedListingSchema.safeParse({ ...listing, images: ["refurbished/k1/1-old.jpg"] }).success).toBe(true);
  });

  it("older listings saved as storage paths still show their photo", () => {
    expect(refurbishedImageUrl("b.app", "refurbished/k1/1-old.jpg")).toBe("https://firebasestorage.googleapis.com/v0/b/b.app/o/refurbished%2Fk1%2F1-old.jpg?alt=media");
    expect(refurbishedImageUrl("b.app", PHOTO)).toBe(PHOTO);
    expect(refurbishedImageUrl("b.app", null)).toBeNull();
  });

  it("Step 4 end-to-end: sells laptop -> saves invoice & PDF -> sends WhatsApp invoice_generated -> removes from landing page -> restores on cancel", async () => {
    process.env.WHATSAPP_ACCESS_TOKEN = "wa-step4-token";
    process.env.WHATSAPP_PHONE_NUMBER_ID = "9988776655";
    const origFetch = globalThis.fetch;
    const fetchCalls: string[] = [];
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      fetchCalls.push(u);
      if (u.endsWith("/media")) return new Response(JSON.stringify({ id: "wa_media_step4" }), { status: 200 });
      return new Response(JSON.stringify({ messages: [{ id: "wamid.STEP4_SALE" }] }), { status: 200 });
    }) as never;

    try {
      const { listingId } = (await asAdmin("upsertRefurbishedListing", listing)) as { listingId: string };
      expect((await listPublicRefurbished()).map((x) => x.id)).toEqual([listingId]);
      expect(await getPublicRefurbished(listingId)).not.toBeNull();

      const sale = (await asAdmin("recordRefurbishedSale", {
        listingId,
        customerName: "Suresh Babu",
        customerPhone: "9848012345",
        sellingPricePaise: 2_350_000,
        discountPaise: 50_000,
        gstRateBps: 0,
        paymentStatus: "paid",
        paymentMethod: "upi",
        clientRequestId: `step4-sale-${Date.now()}-abcdefgh`,
      })) as {
        saleId: string;
        code: string;
        invoiceId: string;
        invoiceCode: string;
        totalPaise: number;
        whatsappDelivery: { status: string; messageId: string; templateName: string };
      };

      expect(sale.totalPaise).toBe(2_300_000);
      expect(sale.whatsappDelivery).toMatchObject({
        status: "sent",
        messageId: "wamid.STEP4_SALE",
        templateName: "invoice_generated",
      });
      expect(fetchCalls.some((u) => u.endsWith("/media"))).toBe(true);
      expect(fetchCalls.some((u) => u.endsWith("/messages"))).toBe(true);

      // Listing becomes sold and disappears from public catalog + HomePage Section 2 automatically
      expect(h.db.all("refurbishedListings")[0]).toMatchObject({ status: "sold", soldSaleId: sale.saleId });
      expect(await listPublicRefurbished()).toEqual([]);
      expect(await getPublicRefurbished(listingId)).toBeNull();

      const { default: HomePage } = await import("@/app/(public)/page");
      const { unmount } = renderWithProviders(await HomePage());
      const section2 = screen.getByTestId("landing-refurbished-section");
      expect(within(section2).queryByText(listing.title)).toBeNull();
      expect(within(section2).getByTestId("landing-refurbished-empty")).toBeInTheDocument();
      expect(section2.querySelectorAll("img")).toHaveLength(0);
      unmount();

      // Duplicate sale blocked & manual un-sell blocked
      await expect(
        asAdmin("recordRefurbishedSale", {
          listingId,
          customerName: "Another Buyer",
          customerPhone: "9848012346",
          sellingPricePaise: 2_350_000,
          discountPaise: 0,
          gstRateBps: 0,
          paymentStatus: "paid",
          paymentMethod: "cash",
          clientRequestId: `step4-dup-${Date.now()}-abcdefgh`,
        }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      await expect(asAdmin("upsertRefurbishedListing", { ...listing, listingId, status: "available" })).rejects.toMatchObject({
        code: "BUSINESS_RULE",
      });

      // Sales history and invoice history reflect the sale & WhatsApp delivery
      const history = (await asAdmin("listRefurbishedSales", {})) as {
        sales: { id: string; whatsappDelivery: { status: string } }[];
      };
      expect(history.sales[0]).toMatchObject({ id: sale.saleId, whatsappDelivery: { status: "sent" } });

      // Cancelling the sale restores the unit back to available stock on website
      await asAdmin("cancelRefurbishedSale", { saleId: sale.saleId, reason: "Customer upgraded to another model" });
      expect(h.db.all("refurbishedListings")[0]).toMatchObject({ status: "available", soldSaleId: null });
      expect((await listPublicRefurbished()).map((x) => x.id)).toEqual([listingId]);
    } finally {
      globalThis.fetch = origFetch;
      delete process.env.WHATSAPP_ACCESS_TOKEN;
      delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    }
  });
});

describe("admin form: photos preview instantly and are sent on save", () => {
  it("shows a local preview during upload (including empty-MIME camera jpg), then the uploaded photo, and saves its link", async () => {
    vi.resetModules();
    let finish!: (v: string[]) => void;
    vi.doMock("@/lib/data/uploads", async (orig) => ({ ...(await orig<object>()), uploadFiles: vi.fn(() => new Promise<string[]>((r) => (finish = r))) }));
    const sent: unknown[] = [];
    vi.doMock("@/lib/api/client", async (orig) => ({ ...(await orig<object>()), runCommand: vi.fn(async (_n: string, input: unknown) => (sent.push(input), { ok: true, data: { listingId: "L1" } })) }));
    // jsdom has no object URLs; provide them like a browser does.
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:local-1"), revokeObjectURL: vi.fn() });
    const { SchemaForm } = await import("@/components/app/schema-form");
    const { renderWithProviders: renderFresh } = await import("../setup/render");
    const { refurbishedListingSchema: schema } = await import("@lsc/validation");
    const onSubmit = vi.fn(async (v: unknown) => {
      sent.push(v);
    });
    renderFresh(<SchemaForm schema={schema} submitLabel="Save" initial={{ title: "TEST – Claude – delete me X1", brand: "Lenovo", model: "X1", grade: "A", status: "available", pricePaise: "25000", warrantyMonths: 3, images: [] }} fields={[{ name: "title", label: "Title", type: "text" }, { name: "brand", label: "Brand", type: "text" }, { name: "model", label: "Model", type: "text" }, { name: "grade", label: "Grade", type: "text" }, { name: "status", label: "Status", type: "text" }, { name: "warrantyMonths", label: "Warranty", type: "number" }, { name: "images", label: "Photos", type: "files", folder: "refurbished/k1", accept: "image", maxFiles: 8 }, { name: "pricePaise", label: "Price", type: "money" }]} onSubmit={onSubmit} />);
    const input = document.querySelector<HTMLInputElement>('input[type="file"][multiple]')!;
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "camera-front.jpg", { type: "" })] } });
    expect(await screen.findByTestId("images-pending")).toBeInTheDocument();
    expect(screen.getByTestId("images-pending").querySelector("img")).toHaveAttribute("src", "blob:local-1");
    finish([PHOTO]);
    await waitFor(() => expect(screen.queryByTestId("images-pending")).toBeNull());
    expect(screen.getByTestId("images-list").querySelector("img")).toHaveAttribute("src", PHOTO);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ images: [PHOTO], pricePaise: 2_500_000 });
  });
});
