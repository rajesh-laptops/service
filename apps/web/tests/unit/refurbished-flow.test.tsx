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
vi.mock("../../../../packages/server/src/firebase", async (orig) => ({ ...(await orig<object>()), db: () => h.db, isAdminConfigured: () => true }));
// Only the sign-in check is stubbed (token → this admin); role/permission/status checks run for real.
vi.mock("../../../../packages/server/src/modules/users", async (orig) => ({
  ...(await orig<object>()),
  verifyIdTokenStrict: async () => ({ uid: "admin1" }),
  loadCaller: async () => ({ uid: "admin1", role: "admin", displayName: "TEST – Claude – delete me", permissions: [], status: "active" }),
}));

import { executeCommand, getPublicRefurbished, listPublicRefurbished } from "@lsc/server";
import { RefurbishedGrid, refurbishedImageUrl } from "@/features/public/business";
import { renderWithProviders } from "../setup/render";

const PHOTO = "https://firebasestorage.googleapis.com/v0/b/rajesh-laptop-service.firebasestorage.app/o/refurbished%2Fk1%2F1-abc-front.jpg?alt=media&token=t1";
const PHOTO2 = "https://firebasestorage.googleapis.com/v0/b/rajesh-laptop-service.firebasestorage.app/o/refurbished%2Fk1%2F2-def-keyboard.jpg?alt=media&token=t2";

async function asAdmin(command: string, input: unknown) {
  return executeCommand(command, input, { idToken: "test-token", requestId: "test", ip: "127.0.0.1", processNotifications: false });
}

beforeEach(() => {
  h.db = new FakeDb();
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
    expect(within(card).getByTestId("refurb-price")).toHaveTextContent("22,999");
    expect(within(card).getByText(/8% off/)).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "View details" })).toHaveAttribute("href", `/refurbished/${listingId}`);
    expect(within(card).getByRole("link", { name: /Enquire/i })).toHaveAttribute("href", expect.stringContaining("wa.me/919182457516"));
    expect(await getPublicRefurbished(listingId)).toMatchObject({ title: listing.title, images: [PHOTO, PHOTO2] });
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
});

describe("admin form: photos preview instantly and are sent on save", () => {
  it("shows a local preview during upload, then the uploaded photo, and saves its link", async () => {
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
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "front.jpg", { type: "image/jpeg" })] } });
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
