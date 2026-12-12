/** The website shows Google reviews only; "Write a review" always goes to Google. */
import { GOOGLE_REVIEW_URL } from "@lsc/business-rules";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../setup/render";

const calls = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<object>()),
  runCommand: vi.fn(async (name: string) => {
    calls.push(name);
    return { ok: true, data: { reviews: [] } };
  }),
}));

import { GoogleReviewsNotice, LiveHomeReviewsSection } from "@/features/public/reviews";

describe("Google-only reviews", () => {
  it("with no synced reviews yet, shows a short note and a link to read them on Google (no second Write button)", () => {
    renderWithProviders(<GoogleReviewsNotice />);
    expect(screen.getByRole("link", { name: /read on google/i })).toBeInTheDocument();
    expect(document.querySelector(`a[href="${GOOGLE_REVIEW_URL}"]`)).toBeNull();
    expect(document.querySelector('a[href*="review-preview"]')).toBeNull();
  });

  it("the home section shows Google reviews and never asks for website feedback", () => {
    renderWithProviders(
      <LiveHomeReviewsSection initialGoogleReviews={[{ id: "g1", reviewerName: "TEST – Claude – delete me", rating: 5, text: "Quick screen replacement", publishedAt: null, dateLabel: null, ownerReply: null } as never]} />,
    );
    expect(screen.getAllByText("Quick screen replacement").length).toBeGreaterThan(0);
    expect(calls).not.toContain("listApprovedCustomerReviews");
  });
});
