import { parseReviewsText } from "@lsc/server/reviews/parse";
import { describe, expect, it } from "vitest";

const sample = [
  "Asha R",
  "Local Guide · 12 reviews · 3 photos",
  "5/5",
  "2 months ago",
  "Screen replaced the same day.",
  "Like",
  "Share",
  "Response from the owner 2 months ago",
  "Thank you for visiting.",
  "Vikram",
  "4 reviews",
  "a year ago",
  "Battery works fine now.",
  "Meena",
  "1 review",
  "★★★★☆",
  "3 weeks ago",
  "Asha R",
  "Local Guide · 12 reviews · 3 photos",
  "5/5",
  "2 months ago",
  "Screen replaced the same day.",
].join("\n");

describe("historical review parser", () => {
  const reviews = parseReviewsText(sample);

  it("extracts reviewers, text, dates and owner replies and removes duplicates", () => {
    expect(reviews.map((r) => r.reviewerName)).toEqual(["Asha R", "Vikram", "Meena"]);
    expect(reviews[0]).toMatchObject({ rating: 5, text: "Screen replaced the same day.", dateLabel: "2 months ago", ownerReply: { text: "Thank you for visiting.", dateLabel: "2 months ago" } });
  });

  it("never invents a rating that the text does not state", () => {
    expect(reviews[1]!.rating).toBeNull();
    expect(reviews[2]!.rating).toBe(4);
  });

  it("keeps rating-only reviews without inventing text", () => {
    expect(reviews[2]!.text).toBeNull();
  });
});
