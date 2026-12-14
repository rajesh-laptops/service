/** Verifies live Google Business Profile reviews section, All Reviews modal, ISO reply date formatting, and 9:16 Reel single-active video hover/auto-play. */
import type { MediaItemDoc } from "@lsc/shared-types";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../setup/render";

const runCommandMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<object>()),
  runCommand: (...args: unknown[]) => runCommandMock(...args),
}));

import { InstagramReelsStrip } from "@/features/public/instagram-reels";
import { LiveGoogleReviewsSection, ReviewCard, computeReviewSummary, type ReviewItem } from "@/features/public/reviews";

const sampleReviews: ReviewItem[] = [
  {
    id: "gbp_1",
    source: "google_business_profile",
    reviewerName: "Kiran Reddy",
    rating: 5,
    text: "Fixed my MacBook Pro power IC on the same day. Transparent pricing.",
    dateLabel: null,
    publishedAt: "2026-12-01T09:00:00Z",
    ownerReply: { text: "Thank you Kiran!", dateLabel: "2026-12-02T10:15:00Z" },
  },
  {
    id: "gbp_2",
    source: "google_business_profile",
    reviewerName: "Anusha Devi",
    rating: 4,
    text: "Clean screen replacement for my Dell Inspiron laptop.",
    dateLabel: null,
    publishedAt: "2026-11-28T11:30:00Z",
    ownerReply: null,
  },
];

describe("LiveGoogleReviewsSection & ReviewCard", () => {
  beforeEach(() => {
    runCommandMock.mockReset();
  });

  it("formats raw ISO ownerReply timestamps cleanly instead of rendering raw ISO strings", () => {
    renderWithProviders(<ReviewCard review={sampleReviews[0]!} />);
    expect(screen.getByText(/Thank you Kiran!/)).toBeInTheDocument();
    expect(screen.queryByText(/2026-12-02T10:15:00Z/)).toBeNull();
    expect(screen.getByText(/2 Dec 2026/)).toBeInTheDocument();
  });

  it("recovers live Google Business Profile reviews & rating when initial SSR list is empty", async () => {
    runCommandMock.mockResolvedValue({
      ok: true,
      data: {
        reviews: sampleReviews,
        source: "google",
        summary: computeReviewSummary(sampleReviews),
        lastSyncedAt: "2026-12-10T08:00:00Z",
      },
    });

    renderWithProviders(
      <LiveGoogleReviewsSection
        initialReviews={[]}
        initialSummary={computeReviewSummary([])}
        initialSource="historical"
        googleProfileUrl="https://www.google.com/maps?q=18.436719,79.123160"
        googleReviewUrl="https://g.page/r/CXcojrqoYpdZEAE/review"
      />,
    );

    await waitFor(() => expect(screen.getByTestId("landing-google-rating")).toBeInTheDocument());
    expect(screen.getByTestId("landing-google-rating").textContent).toContain("4.5");
    expect(screen.getByTestId("landing-google-rating").textContent).toContain("(2)");
    expect(screen.getByTestId("google-live-source")).toBeInTheDocument();
    expect(screen.getAllByText(/Fixed my MacBook Pro power IC/).length).toBeGreaterThan(0);
  });

  it("opens All Google Reviews modal with star rating filter and keyword search", () => {
    renderWithProviders(
      <LiveGoogleReviewsSection
        initialReviews={sampleReviews}
        initialSummary={computeReviewSummary(sampleReviews)}
        initialSource="google"
        initialLastSyncedAt="2026-12-10T08:00:00Z"
        googleProfileUrl="https://www.google.com/maps?q=18.436719,79.123160"
        googleReviewUrl="https://g.page/r/CXcojrqoYpdZEAE/review"
      />,
    );

    fireEvent.click(screen.getByTestId("view-all-google-reviews"));
    const dialog = screen.getByTestId("all-google-reviews-dialog");
    expect(dialog).toBeInTheDocument();

    // Filter to 4-star reviews only
    fireEvent.click(screen.getByTestId("reviews-filter-star-4"));
    expect(dialog.textContent).toContain("Anusha Devi");
    expect(dialog.textContent).not.toContain("Kiran Reddy");

    // Clear 4-star filter and search by keyword
    fireEvent.click(screen.getByTestId("reviews-filter-star-4"));
    fireEvent.change(screen.getByTestId("all-reviews-search"), { target: { value: "MacBook" } });
    expect(dialog.textContent).toContain("Kiran Reddy");
    expect(dialog.textContent).not.toContain("Anusha Devi");
  });
});

describe("InstagramReelsStrip 9:16 single-active video hover preview", () => {
  const mkReel = (id: string) =>
    ({
      id,
      type: "instagram",
      title: `Workshop Reel ${id}`,
      caption: null,
      instagramUrl: `https://www.instagram.com/reel/REEL${id}/`,
      storagePath: `gallery/r${id}/clip.mp4`,
      thumbnailPath: `gallery/r${id}/cover.webp`,
      displayOrder: Number(id),
      active: true,
    }) as MediaItemDoc;

  it("coordinates single-active video preview across cards and decouples mute toggle from playback", async () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    try {
      render(<InstagramReelsStrip bucket="b" items={[mkReel("1"), mkReel("2")]} />);
      const cards = screen.getAllByTestId("instagram-card");
      const videos = screen.getAllByTestId("reel-preview-video") as HTMLVideoElement[];

      // Hover first 9:16 Reel → plays card 1 only
      fireEvent.mouseEnter(cards[0]!);
      await waitFor(() => expect(playSpy).toHaveBeenCalledTimes(1));
      expect(cards[0]!.getAttribute("data-preview-active")).toBe("true");
      expect(cards[1]!.getAttribute("data-preview-active")).toBe("false");

      // Fire onPlaying → live Preview equalizer badge appears
      fireEvent.playing(videos[0]!);
      expect(screen.getByTestId("reel-live-preview-badge")).toBeInTheDocument();

      // Toggling Mute/Unmute updates video.muted WITHOUT re-invoking play()
      const muteBtn = screen.getByTestId("reel-mute-toggle");
      fireEvent.click(muteBtn);
      expect(videos[0]!.muted).toBe(false);
      expect(playSpy).toHaveBeenCalledTimes(1);

      // Hover second 9:16 Reel → pauses first, plays second
      fireEvent.mouseLeave(cards[0]!);
      fireEvent.mouseEnter(cards[1]!);
      await waitFor(() => expect(playSpy).toHaveBeenCalledTimes(2));
      expect(pauseSpy).toHaveBeenCalled();
      expect(cards[0]!.getAttribute("data-preview-active")).toBe("false");
      expect(cards[1]!.getAttribute("data-preview-active")).toBe("true");
    } finally {
      playSpy.mockRestore();
      pauseSpy.mockRestore();
    }
  });
});
