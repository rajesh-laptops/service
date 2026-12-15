import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMMANDS } from "@lsc/server";
import {
  recordStaffTransactionSchema,
  reviewStaffTransactionSchema,
  saveBlogPostSchema,
  submitCustomerReviewSchema,
} from "@lsc/validation";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { isAudioUrl } from "@/components/app/attachment-gallery";
import { VoiceRecorder } from "@/components/app/voice-recorder";
import { flattenNav, NAVIGATION } from "@/config/navigation";
import { ArticleBody, readingMinutes } from "@/features/blog/article";
import { renderWithProviders } from "../setup/render";

const rid = "req_12345678";

describe("staff money entries", () => {
  it("requires a repair for money received from a customer, but not for a hand-over", () => {
    const base = { amountPaise: 150000, method: "cash", clientRequestId: rid };
    expect(recordStaffTransactionSchema.safeParse({ ...base, type: "RECEIVED_FROM_CUSTOMER" }).success).toBe(false);
    expect(recordStaffTransactionSchema.safeParse({ ...base, type: "RECEIVED_FROM_CUSTOMER", serviceId: "svc_1" }).success).toBe(true);
    expect(recordStaffTransactionSchema.safeParse({ ...base, type: "HANDED_TO_SHOP" }).success).toBe(true);
  });
  it("rejects zero or negative amounts and malformed dates", () => {
    const base = { type: "HANDED_TO_SHOP", method: "upi", clientRequestId: rid };
    expect(recordStaffTransactionSchema.safeParse({ ...base, amountPaise: 0 }).success).toBe(false);
    expect(recordStaffTransactionSchema.safeParse({ ...base, amountPaise: -100 }).success).toBe(false);
    expect(recordStaffTransactionSchema.safeParse({ ...base, amountPaise: 100, occurredAt: "04/12/2026" }).success).toBe(false);
    expect(recordStaffTransactionSchema.safeParse({ ...base, amountPaise: 100, occurredAt: "2026-12-04T15:30" }).success).toBe(true);
  });
  it("needs a reason to reject an entry", () => {
    expect(reviewStaffTransactionSchema.safeParse({ transactionId: "tx_1", decision: "verify" }).success).toBe(true);
    expect(reviewStaffTransactionSchema.safeParse({ transactionId: "tx_1", decision: "reject" }).success).toBe(false);
    expect(reviewStaffTransactionSchema.safeParse({ transactionId: "tx_1", decision: "reject", note: "Cash not received" }).success).toBe(true);
  });
  it("only staff/admin can record, only admins can verify", () => {
    expect(COMMANDS.recordStaffTransaction!.access).toEqual({ kind: "user", roles: ["admin", "staff"] });
    expect(COMMANDS.reviewStaffTransaction!.access).toEqual({ kind: "user", roles: ["admin"] });
  });
});

describe("website reviews and blog", () => {
  it("validates customer feedback and keeps moderation server-side", () => {
    const ok = { name: "Kiran", rating: 5, message: "Quick and honest repair, thank you!", clientRequestId: rid };
    expect(submitCustomerReviewSchema.safeParse(ok).success).toBe(true);
    expect(submitCustomerReviewSchema.safeParse({ ...ok, rating: 6 }).success).toBe(false);
    expect(submitCustomerReviewSchema.safeParse({ ...ok, rating: 0 }).success).toBe(false);
    expect(submitCustomerReviewSchema.safeParse({ ...ok, message: "ok" }).success).toBe(false);
    // Website feedback was removed (Google reviews only): nobody can submit or publish it any more.
    expect(COMMANDS.submitCustomerReview).toBeUndefined();
    expect(COMMANDS.moderateCustomerReview).toBeUndefined();
    expect(COMMANDS.listApprovedCustomerReviews).toBeUndefined();
  });
  it("validates blog posts and restricts deletion to admins", () => {
    const post = { title: "How to keep your laptop cool", slug: "keep-laptop-cool", excerpt: "Simple habits that stop overheating and fan noise.", content: "x ".repeat(80), category: "heating" };
    expect(saveBlogPostSchema.safeParse(post).success).toBe(true);
    expect(saveBlogPostSchema.safeParse({ ...post, slug: "Keep Laptop Cool" }).success).toBe(false);
    expect(saveBlogPostSchema.safeParse({ ...post, slug: "-bad-" }).success).toBe(false);
    expect(saveBlogPostSchema.safeParse({ ...post, content: "too short" }).success).toBe(false);
    expect(saveBlogPostSchema.safeParse({ ...post, coverImage: "javascript:alert(1)" }).success).toBe(false);
    expect(COMMANDS.deleteBlogPost!.access).toEqual({ kind: "user", roles: ["admin"] });
    // Any staff member reaches the command; the handler then requires a manager (content.publish /
    // settings.manage) — see content-workflow.test.ts.
    expect(COMMANDS.setBlogPostStatus!.access).toMatchObject({ kind: "user" });
  });
  it("renders articles as text — headings, lists, bold and links — never raw HTML", () => {
    const { container } = render(<ArticleBody content={"## Clean the fan\n\nUse **compressed air** and see [our service](/services).\n\n- Switch off\n- Unplug\n\n<script>alert(1)</script>"} />);
    expect(screen.getByRole("heading", { level: 2, name: "Clean the fan" })).toBeInTheDocument();
    expect(screen.getByText("compressed air").tagName).toBe("STRONG");
    expect(screen.getByRole("link", { name: "our service" })).toHaveAttribute("href", "/services");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByText("<script>alert(1)</script>")).toBeInTheDocument();
    render(<ArticleBody content="[bad](javascript:alert(1))" />);
    expect(screen.queryByRole("link", { name: "bad" })).toBeNull();
    expect(readingMinutes("word ".repeat(450))).toBe(2);
  });
});

describe("voice notes", () => {
  it("recognises recorded voice notes and audio attachments", () => {
    expect(isAudioUrl("https://res.cloudinary.com/x/video/upload/v1/customers/C1/services/S1/voice/note.webm")).toBe(true);
    expect(isAudioUrl("https://blob.example.com/dealers/D1/submissions/k/voice-note.m4a?x=1")).toBe(true);
    expect(isAudioUrl("https://blob.example.com/customers/C1/services/S1/repair/photo.jpg")).toBe(false);
  });
  it("explains clearly when the browser cannot record audio", async () => {
    renderWithProviders(<VoiceRecorder folder="customers/C1/services/S1/voice" onSaved={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: /start recording/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/cannot record audio/i);
  });
});

describe("rules and navigation for the new modules", () => {
  const rules = readFileSync(join(__dirname, "../../../../firebase/firestore.rules"), "utf8");
  it("staff read only their own money entries; feedback is staff-only; drafts stay private", () => {
    expect(rules).toMatch(/match \/staffTransactions\/\{id\} \{\s+allow read: if \(isActiveUser\(\) && resource\.data\.staffUid == uid\(\)\) \|\| staffCan\('payments\.view'\);\s+allow create, update, delete: if false;\s+\}/);
    // Every function called in the rules must exist, otherwise Firebase rejects the whole file on publish.
    const defined = new Set([...rules.matchAll(/function\s+(\w+)\s*\(/g)].map((m) => m[1]));
    const code = rules.replace(/\/\/.*$/gm, "");
    const called = [...code.matchAll(/(?<![.\w$])([a-zA-Z_]\w*)\s*\(/g)].map((m) => m[1]!).filter((n) => !["function", "exists", "get", "if", "match", "service"].includes(n));
    expect(called.filter((n) => !defined.has(n))).toEqual([]);
    // Staff can read their own not-yet-created attendance record (keeps the check-in card live).
    expect(rules).toContain("resource == null && id.matches('^' + uid() + '_[0-9]{4}-[0-9]{2}-[0-9]{2}$')");
    expect(rules).toMatch(/match \/customerReviews\/\{id\} \{\s+allow read: if staffCan\('settings\.manage'\);/);
    expect(rules).toMatch(/match \/blogPosts\/\{id\} \{\s+allow read: if resource\.data\.status == 'PUBLISHED' \|\| staffCan\('settings\.manage'\) \|\| staffCan\('content\.create'\) \|\| staffCan\('content\.publish'\);\s+allow create, update, delete: if false;/);
  });
  it("adds money entries for staff and admins, and the blog for website managers", () => {
    expect(flattenNav(NAVIGATION.staff).some((i) => i.href === "/staff/money")).toBe(true);
    expect(flattenNav(NAVIGATION.admin).find((i) => i.href === "/admin/staff-money")?.permission).toBe("payments.view");
    expect(flattenNav(NAVIGATION.admin).find((i) => i.href === "/admin/blog")?.permission).toBe("settings.manage");
  });
});
