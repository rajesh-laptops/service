import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ownsProfileMedia } from "@lsc/server";
import { saveDigitalProfileSchema } from "@lsc/validation";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DigitalProfileCard, mobile10 } from "@/features/profile/digital-profile-card";
import { profileUrl } from "@/features/profile/profile-url";

const labels = { call: "Call", whatsapp: "WhatsApp", email: "Email", website: "Website", save: "Save contact", share: "Share", copy: "Copy link", copied: "Copied", qr: "QR", downloadQr: "Download QR" };
const base = { username: "ravi-k", displayName: "TEST – Claude – delete me", designation: null, company: null, about: null, photoUrl: null, coverUrl: null, phone: null, whatsapp: null, email: null, website: null };

describe("digital profile", () => {
  it("public page imports the link helper from shared (server-safe) code, not the client card", () => {
    const page = readFileSync(join(__dirname, "../../src/app/(public)/[username]/page.tsx"), "utf8");
    expect(page).toContain('from "@/features/profile/profile-url"');
    expect(page).not.toMatch(/profileUrl[^\n]*from "@\/features\/profile\/digital-profile-card"/);
    expect(readFileSync(join(__dirname, "../../src/features/profile/profile-url.ts"), "utf8")).not.toContain("use client");
    expect(profileUrl("ravi-k")).toBe("https://laptoprefix.in/ravi-k");
  });

  it("Call and WhatsApp buttons use the saved +91 number correctly (no double +91)", () => {
    render(<DigitalProfileCard p={{ ...base, phone: "+919876543210", whatsapp: "+919123456789" }} labels={labels} />);
    expect(screen.getByRole("link", { name: /Call/ })).toHaveAttribute("href", "tel:+919876543210");
    expect(screen.getByRole("link", { name: /Call/ })).toHaveTextContent("+91 98765 43210");
    expect(screen.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", "https://wa.me/919123456789");
  });

  it("normalizes mobile numbers in any saved form", () => {
    expect(mobile10("+919876543210")).toBe("9876543210");
    expect(mobile10("98765 43210")).toBe("9876543210");
    expect(mobile10("12345")).toBeNull();
    expect(mobile10(null)).toBeNull();
  });

  it("website only accepts http(s) links; a bare domain gets https://", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,hi", "ftp://x.com"]) {
      expect(saveDigitalProfileSchema.safeParse({ username: "ravi-k", displayName: "Ravi K", website: bad }).success, bad).toBe(false);
    }
    const r = saveDigitalProfileSchema.safeParse({ username: "ravi-k", displayName: "Ravi K", website: "example.com" });
    expect(r.success && r.data.website).toBe("https://example.com");
    expect(saveDigitalProfileSchema.safeParse({ username: "ravi-k", displayName: "Ravi K", website: "" }).success).toBe(true);
  });

  it("the card never renders an unsafe website link, even from older saved data", () => {
    render(<DigitalProfileCard p={{ ...base, website: "javascript:alert(1)" }} labels={labels} />);
    expect(screen.getByRole("link", { name: /Website/ }).getAttribute("href")).toMatch(/^https:\/\//);
  });

  it("profile photos must come from the user's own storage folder", () => {
    const uid = "abcUID123";
    expect(ownsProfileMedia(`https://evil.example/profiles/${uid}/p.jpg`, uid)).toBe(false);
    expect(ownsProfileMedia(`https://firebasestorage.googleapis.com/v0/b/b/o/profiles%2F${uid}%2Fp.jpg?alt=media`, uid)).toBe(true);
    expect(ownsProfileMedia(`https://firebasestorage.googleapis.com/v0/b/b/o/profiles%2F${uid}%2F..%2Fx%2Fp.jpg`, uid)).toBe(false);
  });
});
