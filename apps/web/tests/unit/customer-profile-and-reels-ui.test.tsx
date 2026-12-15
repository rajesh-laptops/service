/** Customer profile (WhatsApp, archive/delete) and the Instagram Reels strip — real components. */
import type { MediaItemDoc } from "@lsc/shared-types";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as ApiClient from "@/lib/api/client";
import { renderWithProviders } from "../setup/render";

const state = vi.hoisted(() => ({ role: "staff" as "staff" | "admin", perms: [] as string[], commands: [] as { name: string; input: unknown }[], invoicePaid: 400_000 }));

vi.mock("@/features/auth/auth-provider", () => ({ useAuth: () => ({ profile: { uid: "u1", role: state.role, permissions: state.perms, displayName: "TEST – Claude – delete me" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/staff/customers" }));
vi.mock("@/lib/data/firestore-hooks", () => ({ useLiveCollection: () => ({ status: "success", data: [] }), useStaffProfiles: () => ({ status: "success", data: [] }), useLiveDoc: () => ({ status: "success", data: null }) }));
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
import {
  FollowInstagramButton,
  INSTAGRAM_PROFILE_URL,
  InstagramReelsStrip,
  parseInstagramUrl,
} from "@/features/public/instagram-reels";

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

  it("shows only real, active reels and posts: cover image when uploaded, otherwise Instagram's own embed; links open the reel", () => {
    render(
      <InstagramReelsStrip
        bucket="b"
        items={[
          reel("1", { thumbnailPath: "gallery/x/cover.webp" }),
          reel("2"),
          reel("3", { active: false }),
          reel("4", { type: "photo" }),
          reel("5", { title: "Workshop Post", instagramUrl: "https://www.instagram.com/rajesh_laptop_repairs/p/XYZ5/" }),
        ]}
      />,
    );
    const tile = screen.getByTestId("reel-tile");
    expect(tile.getAttribute("href")).toBe("https://www.instagram.com/reel/ABC1/");
    expect(tile.querySelector("img")!.getAttribute("loading")).toBe("lazy");
    const embeds = screen.getAllByTestId("reel-embed");
    expect(embeds[0]!.getAttribute("src")).toBe("https://www.instagram.com/reel/ABC2/embed/");
    expect(embeds[0]!.getAttribute("loading")).toBe("lazy");
    expect(embeds[1]!.getAttribute("src")).toBe("https://www.instagram.com/p/XYZ5/embed/");
    const cards = screen.getAllByTestId("instagram-card");
    expect(cards.map((c) => c.getAttribute("data-kind"))).toEqual(["reel", "reel", "post"]);
    expect(screen.getByTestId("instagram-prev")).toBeTruthy();
    expect(screen.getByTestId("instagram-next")).toBeTruthy();
    expect(screen.queryByText("Reel 3")).toBeNull();
    expect(screen.queryByText("Reel 4")).toBeNull();
  });

  it("handles broken thumbnails and unavailable embeds gracefully without showing broken frames", () => {
    render(
      <InstagramReelsStrip
        bucket="b"
        items={[
          reel("1", { thumbnailPath: "gallery/x/missing.webp" }),
          reel("2"),
        ]}
      />,
    );
    fireEvent.error(screen.getByTestId("reel-tile").querySelector("img")!);
    fireEvent.error(screen.getByTestId("reel-embed"));
    const fallbacks = screen.getAllByTestId("instagram-fallback-tile");
    expect(fallbacks).toHaveLength(2);
    expect(fallbacks[0]!.getAttribute("href")).toBe("https://www.instagram.com/reel/ABC1/");
    expect(fallbacks[1]!.getAttribute("href")).toBe("https://www.instagram.com/reel/ABC2/");
  });

  it("parses reel, reels, tv, and username-prefixed post URLs and links Follow button to official profile", () => {
    expect(parseInstagramUrl("https://www.instagram.com/rajesh_laptop_repairs/reels/D12345/")?.embedSrc).toBe("https://www.instagram.com/reel/D12345/embed/");
    expect(parseInstagramUrl("https://instagram.com/p/POST99/")?.kind).toBe("post");
    expect(parseInstagramUrl("https://example.com/reel/FAKE/")).toBeNull();
    render(<FollowInstagramButton />);
    expect(screen.getByTestId("instagram-follow").getAttribute("href")).toBe(INSTAGRAM_PROFILE_URL);
  });

  it("plays muted 9:16 Reel preview clip on hover, pauses on leave, toggles mute, and falls back gracefully on video error", async () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    try {
      render(
        <InstagramReelsStrip
          bucket="b"
          items={[
            reel("1", { thumbnailPath: "gallery/x/cover.webp", storagePath: "gallery/x/preview.mp4" }),
          ]}
        />,
      );
      const card = screen.getByTestId("instagram-card");
      const video = screen.getByTestId("reel-preview-video") as HTMLVideoElement;
      const playBadge = screen.getByTestId("reel-play-badge");
      expect(video.muted).toBe(true);
      expect(video.loop).toBe(true);
      expect(video.getAttribute("playsinline")).not.toBeNull();
      expect(playBadge.getAttribute("data-state")).toBe("idle");
      expect(screen.getByTestId("reel-hover-progress")).toBeTruthy();

      fireEvent.mouseEnter(card);
      await waitFor(() => expect(playSpy).toHaveBeenCalled());
      expect(card.getAttribute("data-preview-active")).toBe("true");
      expect(playBadge.getAttribute("data-state")).toBe("active");

      fireEvent.playing(video);
      expect(playBadge.getAttribute("data-state")).toBe("playing");

      const muteBtn = screen.getByTestId("reel-mute-toggle");
      expect(muteBtn.getAttribute("aria-label")).toBe("Unmute preview");
      fireEvent.click(muteBtn);
      expect(muteBtn.getAttribute("aria-label")).toBe("Mute preview");

      fireEvent.mouseLeave(card);
      fireEvent.pause(video);
      expect(pauseSpy).toHaveBeenCalled();
      expect(playBadge.getAttribute("data-state")).toBe("idle");

      // If the preview video fails, the card cleanly keeps the cover thumbnail without a broken player.
      fireEvent.error(video);
      expect(screen.queryByTestId("reel-preview-video")).toBeNull();
      expect(screen.getByTestId("reel-tile").querySelector("img")).toBeTruthy();
      expect(screen.getByTestId("reel-play-badge")).toBeTruthy();
    } finally {
      playSpy.mockRestore();
      pauseSpy.mockRestore();
    }
  });

  it("renders animated play icon badge on 9:16 Reels only (omitted on 4:5 photo posts)", () => {
    render(
      <InstagramReelsStrip
        bucket="b"
        items={[
          reel("1", { thumbnailPath: "gallery/x/reel-cover.webp" }),
          reel("2", {
            title: "Workshop Photo Post",
            instagramUrl: "https://www.instagram.com/p/POST123/",
            thumbnailPath: "gallery/x/post-cover.webp",
          }),
        ]}
      />,
    );
    const cards = screen.getAllByTestId("instagram-card");
    expect(cards[0]!.querySelector('[data-testid="reel-play-badge"]')).toBeTruthy();
    expect(cards[1]!.querySelector('[data-testid="reel-play-badge"]')).toBeNull();
  });

  it("opens an in-page lightbox modal on Reel click with full video/embed, full caption, prev/next navigation, and graceful fallback", async () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    try {
      render(
        <InstagramReelsStrip
          bucket="b"
          items={[
            reel("1", {
              title: "MacBook Pro Logic Board Micro-Soldering",
              caption: "Replaced shorted power IC under the microscope and restored 20V USB-C charging.",
              thumbnailPath: "gallery/x/reel1.webp",
              storagePath: "gallery/x/reel1.mp4",
            }),
            reel("2", {
              title: "Dell XPS Hinge & Display Restoration",
              caption: "Full CNC hinge reinforcement and 4K panel calibration.",
              thumbnailPath: "gallery/x/reel2.webp",
            }),
          ]}
        />,
      );

      const tiles = screen.getAllByTestId("reel-tile");
      fireEvent.click(tiles[0]!);

      expect(screen.getByTestId("reel-lightbox")).toBeTruthy();
      expect(screen.getByTestId("reel-lightbox-title").textContent).toBe("MacBook Pro Logic Board Micro-Soldering");
      expect(screen.getByTestId("reel-lightbox-caption").textContent).toContain("restored 20V USB-C charging");
      expect(screen.getByTestId("reel-lightbox-counter").textContent).toBe("1 / 2");
      expect(screen.getByTestId("reel-lightbox-open-instagram").getAttribute("href")).toBe(
        "https://www.instagram.com/reel/ABC1/",
      );

      const modalVideo = screen.getByTestId("reel-lightbox-video") as HTMLVideoElement;
      expect(modalVideo.controls).toBe(true);
      expect(modalVideo.getAttribute("src")).toContain("reel1.mp4");

      // Step to the second Reel (cover-only → loads Instagram's official embed in the lightbox)
      fireEvent.click(screen.getByTestId("reel-lightbox-next"));
      expect(screen.getByTestId("reel-lightbox-title").textContent).toBe("Dell XPS Hinge & Display Restoration");
      expect(screen.getByTestId("reel-lightbox-caption").textContent).toContain("4K panel calibration");
      expect(screen.getByTestId("reel-lightbox-counter").textContent).toBe("2 / 2");

      const modalEmbed = screen.getByTestId("reel-lightbox-embed");
      expect(modalEmbed.getAttribute("src")).toBe("https://www.instagram.com/reel/ABC2/embed/");

      // If the embed fails inside the lightbox, show a clean fallback linking to Instagram
      fireEvent.error(modalEmbed);
      expect(screen.getByTestId("reel-lightbox-fallback")).toBeTruthy();

      // Step back to Reel 1 via keyboard ArrowLeft
      fireEvent.keyDown(screen.getByTestId("reel-lightbox"), { key: "ArrowLeft" });
      expect(screen.getByTestId("reel-lightbox-title").textContent).toBe("MacBook Pro Logic Board Micro-Soldering");

      // Close modal cleanly
      fireEvent.click(screen.getByRole("button", { name: "Close Reel viewer" }));
      await waitFor(() => expect(screen.queryByTestId("reel-lightbox")).toBeNull());
    } finally {
      playSpy.mockRestore();
      pauseSpy.mockRestore();
    }
  });

  it("auto-scrolls horizontally, loops at the end, pauses on toggle/lightbox, and plays embed-only Reels inside the website on click", () => {
    vi.useFakeTimers();
    try {
      render(
        <InstagramReelsStrip
          bucket="b"
          items={[
            reel("1", { title: "Embed Reel One", caption: "Motherboard power rail diagnostics." }),
            reel("2", { title: "Embed Reel Two", caption: "Thermal paste & fan service." }),
          ]}
        />,
      );

      const strip = screen.getByTestId("instagram-reels");
      const scroller = screen.getByRole("list", { name: "Instagram Reels and Posts" }) as HTMLDivElement;
      Object.defineProperty(scroller, "scrollWidth", { value: 900, configurable: true });
      Object.defineProperty(scroller, "clientWidth", { value: 400, configurable: true });
      scroller.scrollLeft = 0;

      expect(strip.getAttribute("data-autoscroll")).toBe("running");

      // Advance one auto-scroll tick → horizontal scroll advances smoothly
      act(() => {
        vi.advanceTimersByTime(3500);
      });
      expect(scroller.scrollLeft).toBeGreaterThan(0);

      // Reach end of horizontal track → next tick loops back to 0
      scroller.scrollLeft = 500;
      act(() => {
        vi.advanceTimersByTime(3500);
      });
      expect(scroller.scrollLeft).toBe(0);

      // Pause & resume auto-scroll button works immediately
      const toggle = screen.getByTestId("instagram-autoscroll-toggle");
      fireEvent.click(toggle);
      expect(strip.getAttribute("data-autoscroll")).toBe("paused");
      fireEvent.click(toggle);
      expect(strip.getAttribute("data-autoscroll")).toBe("running");

      // Clicking an embed-only 9:16 Reel plays it inside the website lightbox and pauses auto-scroll
      const embedTriggers = screen.getAllByTestId("reel-embed-trigger");
      fireEvent.click(embedTriggers[0]!);
      expect(screen.getByTestId("reel-lightbox")).toBeTruthy();
      expect(screen.getByTestId("reel-lightbox-title").textContent).toBe("Embed Reel One");
      expect(screen.getByTestId("reel-lightbox-embed").getAttribute("src")).toBe(
        "https://www.instagram.com/reel/ABC1/embed/",
      );
      expect(strip.getAttribute("data-autoscroll")).toBe("paused");
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders nothing when no reels are added (no placeholders)", () => {
    const { container } = render(<InstagramReelsStrip bucket="b" items={[]} />);
    expect(container.innerHTML).toBe("");
  });
});
