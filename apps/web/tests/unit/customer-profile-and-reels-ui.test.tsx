/** Customer profile (WhatsApp, archive/delete) and the Instagram Reels strip — real components. */
import type { MediaItemDoc } from "@lsc/shared-types";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as ApiClient from "@/lib/api/client";
import { renderWithProviders } from "../setup/render";

const state = vi.hoisted(() => ({ role: "staff" as "staff" | "admin", perms: [] as string[], commands: [] as { name: string; input: unknown }[], invoicePaid: 400_000 }));

vi.mock("@/features/auth/auth-provider", () => ({ useAuth: () => ({ profile: { uid: "u1", role: state.role, permissions: state.perms, displayName: "TEST – Claude – delete me" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/staff/customers" }));
vi.mock("@/lib/data/firestore-hooks", () => ({ useLiveCollection: () => ({ status: "success", data: [] }), useLiveDoc: () => ({ status: "success", data: null }) }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof ApiClient>()),
  runCommand: vi.fn(async (name: string, input: unknown) => {
    state.commands.push({ name, input });
    if (name === "getCustomerHistory") return { ok: true, data: profile(state.invoicePaid) };
    if (name === "getCustomerLinks") return { ok: true, data: { linked: ["repairs"], canDelete: false } };
    return { ok: true, data: {} };
  }),
}));

import { CustomerProfileView, type CustomerProfileData } from "@/features/customers/customers-page";
import { InstagramReelsStrip } from "@/features/public/instagram-reels";

function profile(paid: number): CustomerProfileData {
  return {
    customer: { id: "c1", code: "CUS-1001", name: "TEST – Claude – delete me", phone: "+919876543210", email: null, notes: null, repairs: 1, createdAtMs: 0 },
    repairs: [{ serviceId: "j1", repairId: "RLR-101", laptop: "HP Pavilion", status: "REPAIR_IN_PROGRESS", chargesPaise: 0, paidPaise: 0, atMs: 1 }],
    invoices: [{ invoiceId: "i1", kind: "counter", code: "INV-2026-0042", totalPaise: 1_000_000, paidPaise: paid, balancePaise: 1_000_000 - paid, atMs: 1 }],
    invoiceBalancePaise: 1_000_000 - paid,
  };
}

beforeEach(() => {
  state.role = "staff";
  state.perms = ["services.view", "services.create"];
  state.commands = [];
  state.invoicePaid = 400_000;
});

describe("customer profile", () => {
  it("WhatsApp: choose the unpaid invoice → message uses the latest amounts and the registered number", async () => {
    renderWithProviders(<CustomerProfileView data={profile(200_000)} portal="staff" isAdmin={false} onChanged={() => undefined} />);
    fireEvent.click(screen.getByTestId("customer-whatsapp"));
    expect(screen.getByTestId("cwa-repair-j1")).toBeTruthy();
    fireEvent.click(screen.getByTestId("cwa-invoice-i1"));
    // The screen showed ₹2,000 paid, but the latest record says ₹4,000 — the message uses the latest.
    await waitFor(() => expect(screen.getByTestId("wa-preview").textContent).toContain("Remaining Balance: ₹6,000"));
    expect(screen.getByTestId("wa-preview").textContent).toContain("Advance Paid: ₹4,000");
    const href = screen.getByTestId("cwa-open").getAttribute("href")!;
    expect(href.startsWith("https://wa.me/919876543210?text=")).toBe(true);
    fireEvent.click(screen.getByTestId("cwa-open"));
    expect(screen.getByTestId("cwa-opened").textContent).toMatch(/can.t confirm delivery/);
  });

  it("staff without 'manage customers' see no archive or delete; admin sees archive and why delete isn't possible", async () => {
    const { unmount } = renderWithProviders(<CustomerProfileView data={profile(0)} portal="staff" isAdmin={false} onChanged={() => undefined} />);
    expect(screen.queryByTestId("customer-record-actions")).toBeNull();
    unmount();
    state.role = "admin";
    renderWithProviders(<CustomerProfileView data={profile(0)} portal="admin" isAdmin canArchive onChanged={() => undefined} />);
    expect(screen.getByTestId("customer-archive")).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("customer-delete-blocked").textContent).toMatch(/repairs/));
    expect(screen.queryByTestId("customer-delete")).toBeNull();
  });
});

describe("Instagram Reels strip", () => {
  const reel = (id: string, over: Partial<MediaItemDoc> = {}) => ({ id, type: "instagram", title: `Reel ${id}`, caption: null, instagramUrl: `https://www.instagram.com/reel/ABC${id}/`, storagePath: null, thumbnailPath: null, displayOrder: 0, active: true, ...over }) as MediaItemDoc;

  it("shows only real, active reels: cover image when uploaded, otherwise Instagram's own embed; links open the reel", () => {
    render(<InstagramReelsStrip bucket="b" items={[reel("1", { thumbnailPath: "gallery/x/cover.webp" }), reel("2"), reel("3", { active: false }), reel("4", { type: "photo" })]} />);
    const tile = screen.getByTestId("reel-tile");
    expect(tile.getAttribute("href")).toBe("https://www.instagram.com/reel/ABC1/");
    expect(tile.querySelector("img")!.getAttribute("loading")).toBe("lazy");
    const embed = screen.getByTestId("reel-embed");
    expect(embed.getAttribute("src")).toBe("https://www.instagram.com/reel/ABC2/embed/");
    expect(embed.getAttribute("loading")).toBe("lazy");
    expect(screen.queryByText("Reel 3")).toBeNull();
    expect(screen.queryByText("Reel 4")).toBeNull();
  });

  it("renders nothing when no reels are added (no placeholders)", () => {
    const { container } = render(<InstagramReelsStrip bucket="b" items={[]} />);
    expect(container.innerHTML).toBe("");
  });
});
