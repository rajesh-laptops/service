import { reviewHoldReason } from "@lsc/server";
import { businessProfileSchema } from "@lsc/validation";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as ApiClient from "@/lib/api/client";
import { resolveBusinessInfo } from "@/config/business";
import { renderWithProviders } from "../setup/render";

const state = vi.hoisted(() => ({ commands: [] as { name: string; input: unknown }[], published: true }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof ApiClient>()),
  runCommand: vi.fn(async (name: string, input: { name: string; rating: number; message: string }) => {
    state.commands.push({ name, input });
    if (name === "submitCustomerReview") return { ok: true, data: { received: true, published: state.published, review: state.published ? { id: "r9", name: input.name, rating: input.rating, message: input.message, createdAtMs: Date.now() } : null } };
    return { ok: false, error: { message: "offline" } };
  }),
}));

import { addToSummary, ReviewShowcase } from "@/features/public/review-showcase";
import { SocialLinks } from "@/features/public/social-links";

beforeEach(() => {
  state.commands = [];
  state.published = true;
});

describe("review spam checks", () => {
  it("genuine reviews publish straight away", () => {
    expect(reviewHoldReason("Ravi", "Fixed my HP laptop hinge in one day. Very honest pricing, thank you!")).toBeNull();
    expect(reviewHoldReason("రవి", "చాలా మంచి సర్వీస్, ధన్యవాదాలు! Battery replaced quickly.")).toBeNull();
  });
  it("links, contact details and obvious spam are held for the admin", () => {
    expect(reviewHoldReason("A", "Great! visit https://cheap.example now")).toMatch(/link/);
    expect(reviewHoldReason("A", "best deals at cheapdeals.xyz")).toMatch(/link/);
    expect(reviewHoldReason("A", "email me at spam@example.com please ok")).toMatch(/email/);
    expect(reviewHoldReason("A", "call 98765 43210 for offers today")).toMatch(/phone/);
    expect(reviewHoldReason("A", "GREAT SERVICE BUY NOW CHEAP PRICES")).toMatch(/capitals/);
    expect(reviewHoldReason("A", "good good good good good good good good")).toMatch(/repeated/);
    expect(reviewHoldReason("A", "niceeeeeeeeeee shop")).toMatch(/repeated/);
  });
});

describe("review totals", () => {
  it("adding a review updates count, average and the star breakdown", () => {
    const s = addToSummary({ count: 2, average: 4.5, distribution: [0, 0, 0, 1, 1] }, 3);
    expect(s).toEqual({ count: 3, average: 4, distribution: [0, 0, 1, 1, 1] });
    expect(addToSummary({ count: 0, average: null, distribution: [0, 0, 0, 0, 0] }, 5)).toEqual({ count: 1, average: 5, distribution: [0, 0, 0, 0, 1] });
  });

  it("submitting on the landing page shows the review and the new totals immediately", async () => {
    renderWithProviders(<ReviewShowcase initialReviews={[]} initialSummary={{ count: 0, average: null, distribution: [0, 0, 0, 0, 0] }} />);
    expect(screen.getByText(/No reviews yet/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "TEST – Claude – delete me" } });
    fireEvent.click(screen.getByLabelText("4 out of 5 stars"));
    fireEvent.change(screen.getByLabelText(/your feedback/i), { target: { value: "Quick and honest laptop repair, thank you." } });
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));
    await waitFor(() => expect(screen.getByTestId("review-success")).toHaveTextContent(/live/));
    expect(screen.getByTestId("review-average")).toHaveTextContent("4.0");
    expect(screen.getByTestId("review-count")).toHaveTextContent("1");
    expect(within(screen.getByTestId("customer-review-list")).getByText("Quick and honest laptop repair, thank you.")).toBeInTheDocument();
    expect(state.commands.find((c) => c.name === "submitCustomerReview")?.input).toMatchObject({ rating: 4, website: "" });
  });

  it("held reviews say they will appear after a check and are not shown yet", async () => {
    state.published = false;
    renderWithProviders(<ReviewShowcase initialReviews={[]} initialSummary={{ count: 0, average: null, distribution: [0, 0, 0, 0, 0] }} />);
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "TEST – Claude – delete me" } });
    fireEvent.change(screen.getByLabelText(/your feedback/i), { target: { value: "Visit my site example.com for more deals" } });
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));
    await waitFor(() => expect(screen.getByTestId("review-success")).toHaveTextContent(/quick check/));
    expect(screen.queryByTestId("review-average")).toBeNull();
  });
});

describe("social media links", () => {
  it("business settings accept handles or links and store clean links", () => {
    const base = { businessName: "Rajesh Laptop Repairs", phone: "9182457516", email: "a@b.co", address: "Ground Floor, Sai Shikara Plaza, Vemulawada Road", city: "Karimnagar", state: "Telangana", pincode: "505001", defaultLocale: "en", timezone: "Asia/Kolkata", currency: "INR" };
    const r = businessProfileSchema.safeParse({ ...base, instagramUrl: "@laptoprefix", telegramUrl: "t.me/laptoprefix", xUrl: "" });
    expect(r.success && r.data.instagramUrl).toBe("https://instagram.com/laptoprefix");
    expect(r.success && r.data.telegramUrl).toBe("https://t.me/laptoprefix");
    expect(businessProfileSchema.safeParse({ ...base, linkedinUrl: "https://evil.example" }).success).toBe(false);
  });
  it("only configured platforms are shown (WhatsApp comes from the business number)", () => {
    const info = resolveBusinessInfo({ configured: true, businessName: "X", instagramUrl: "https://instagram.com/x", linkedinUrl: null, xUrl: null, telegramUrl: null, facebookUrl: null, youtubeUrl: "https://youtube.com/@x", whatsappNumber: "+919182457516" } as never);
    expect(info.socialLinks.map((l) => l.key)).toEqual(["instagram", "youtube", "whatsapp"]);
    expect(info.socialLinks.at(-1)!.url).toBe("https://wa.me/919182457516");
    render(<SocialLinks links={info.socialLinks} />);
    expect(screen.getByTestId("social-instagram")).toHaveAttribute("href", "https://instagram.com/x");
    expect(screen.getByTestId("social-instagram")).toHaveAttribute("target", "_blank");
    expect(screen.queryByTestId("social-facebook")).toBeNull();
  });
});
