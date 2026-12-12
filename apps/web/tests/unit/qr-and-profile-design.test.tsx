import { normalizeSocial, TEMPLATE_PRESETS } from "@lsc/constants";
import { COMMANDS } from "@lsc/server";
import { profileThemeSchema, qrStyleSchema, saveDigitalProfileSchema, saveQrDesignSchema } from "@lsc/validation";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as ApiClient from "@/lib/api/client";
import { buildQrPayload, escWifi, QR_TYPES, toPhone } from "@/features/qr/payload";
import { useHistory } from "@/hooks/use-history";
import { renderWithProviders } from "../setup/render";

const state = vi.hoisted(() => ({ commands: [] as { name: string; input: unknown }[] }));
vi.mock("@/features/auth/auth-provider", () => ({ useAuth: () => ({ profile: { uid: "u1", role: "admin", permissions: [], displayName: "Owner" }, getToken: async () => null }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/admin/qr-studio" }));
// Canvas drawing is covered by the real-browser scan test (scripts/qr-scan-check.mjs).
vi.mock("@/features/qr/render", async (orig) => ({ ...(await orig<object>()), renderQrCanvas: vi.fn(async () => ({ toDataURL: () => "data:image/png;base64,AA" })), verifyScannable: vi.fn(async () => true) }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof ApiClient>()),
  runCommand: vi.fn(async (name: string, input: unknown) => {
    state.commands.push({ name, input });
    if (name === "listMyQrDesigns") return { ok: true, data: { designs: [] } };
    if (name === "getMyDigitalProfile") return { ok: true, data: { username: "ravi-k", profile: null, suggestion: "ravi-k" } };
    return { ok: true, data: { designId: "d1" } };
  }),
}));

import { DigitalProfileCard } from "@/features/profile/digital-profile-card";
import { QrStudio } from "@/features/qr/qr-studio";

beforeEach(() => {
  state.commands = [];
});

describe("QR content for all 14 types", () => {
  it("every type has a builder and fields", () => {
    expect(QR_TYPES).toHaveLength(14);
  });
  it("Wi-Fi escapes special characters", () => {
    expect(buildQrPayload("wifi", { ssid: "Shop;WiFi", encryption: "WPA", password: 'a,b:c"d\\' }).payload).toBe('WIFI:T:WPA;S:Shop\\;WiFi;P:a\\,b\\:c\\"d\\\\;;');
    expect(buildQrPayload("wifi", { ssid: "Open", encryption: "nopass" }).payload).toBe("WIFI:T:nopass;S:Open;;");
    expect(buildQrPayload("wifi", { ssid: "x", encryption: "WPA" }).error).toMatch(/password/);
    expect(escWifi("a;b")).toBe("a\\;b");
  });
  it("vCard escapes and validates", () => {
    const p = buildQrPayload("vcard", { firstName: "Ravi", lastName: "K", org: "A;B", phone: "98765 43210", note: "1\n2" }).payload!;
    expect(p).toContain("ORG:A\\;B");
    expect(p).toContain("TEL;TYPE=CELL:+919876543210");
    expect(p).toContain("NOTE:1\\n2");
    expect(buildQrPayload("vcard", { firstName: "R", phone: "123" }).error).toMatch(/phone/);
  });
  it("UPI payment", () => {
    expect(buildQrPayload("payment", { upiId: "shop@okaxis", name: "LAPTOPREFIX", amount: "499.50", note: "RLR-101" }).payload).toBe("upi://pay?pa=shop%40okaxis&pn=LAPTOPREFIX&am=499.50&cu=INR&tn=RLR-101");
    expect(buildQrPayload("payment", { upiId: "not-an-id" }).error).toMatch(/UPI/);
    expect(buildQrPayload("payment", { upiId: "shop@ok", amount: "12.345" }).error).toMatch(/Amount/);
  });
  it("event, location, email, phone, WhatsApp, text", () => {
    expect(buildQrPayload("event", { title: "Clinic", start: "2026-12-24T10:00", end: "2026-12-24T13:00" }).payload).toBe("BEGIN:VEVENT\nSUMMARY:Clinic\nDTSTART:20261224T100000\nDTEND:20261224T130000\nEND:VEVENT");
    expect(buildQrPayload("event", { title: "x", start: "2026-12-24T10:00", end: "2026-12-24T09:00" }).error).toMatch(/after/);
    expect(buildQrPayload("location", { lat: "17.385", lng: "78.4867" }).payload).toBe("https://maps.google.com/?q=17.385,78.4867");
    expect(buildQrPayload("location", { lat: "100", lng: "1" }).error).toBeTruthy();
    expect(buildQrPayload("email", { to: "a@b.co", subject: "Hi & bye" }).payload).toBe("mailto:a@b.co?subject=Hi%20%26%20bye");
    expect(buildQrPayload("phone", { phone: "098765 43210" }).payload).toBe("tel:+919876543210");
    expect(buildQrPayload("whatsapp", { phone: "+91 98765 43210", message: "Hi there" }).payload).toBe("https://wa.me/919876543210?text=Hi%20there");
    expect(buildQrPayload("text", { text: "  " }).error).toBeTruthy();
    expect(toPhone("+1 415 555 0100")).toBe("+14155550100");
  });
  it("app download: store links only; both → smart link on our domain", () => {
    expect(buildQrPayload("app", { android: "https://evil.example/app" }).error).toMatch(/play.google.com/);
    const both = buildQrPayload("app", { android: "https://play.google.com/store/apps/details?id=x", ios: "https://apps.apple.com/app/id1" }, { origin: "https://laptoprefix.in" }).payload!;
    expect(both.startsWith("https://laptoprefix.in/api/qr/app?a=")).toBe(true);
  });
  it("links never accept javascript:", () => {
    expect(buildQrPayload("website", { url: "javascript:alert(1)" }).payload).toBeNull();
  });
});

describe("social links", () => {
  it("handles and links become clean https links; other hosts are refused", () => {
    expect(normalizeSocial("instagram", "@laptoprefix")).toBe("https://instagram.com/laptoprefix");
    expect(normalizeSocial("instagram", "rajesh.laptops")).toBe("https://instagram.com/rajesh.laptops");
    expect(normalizeSocial("youtube", "https://www.youtube.com/@shop")).toBe("https://www.youtube.com/@shop");
    expect(normalizeSocial("x", "twitter.com/shop")).toBe("https://twitter.com/shop");
    expect(normalizeSocial("telegram", "@shop")).toBe("https://t.me/shop");
    expect(normalizeSocial("facebook", "https://evil.example/fb")).toBeNull();
    expect(normalizeSocial("linkedin", "javascript:alert(1)")).toBeNull();
  });
});

describe("profile design data", () => {
  const base = { username: "ravi-k", displayName: "Ravi K" };
  it("old profiles without design fields get the defaults", () => {
    const r = saveDigitalProfileSchema.parse(base);
    expect(r.theme).toEqual(TEMPLATE_PRESETS.classic);
    expect(r.buttons).toEqual({ call: true, whatsapp: true, email: true, website: true, save: true, share: true });
    expect(r.customLinks).toEqual([]);
    expect(profileThemeSchema.parse(undefined).template).toBe("classic");
  });
  it("socials are normalised; bad ones are field errors", () => {
    const ok = saveDigitalProfileSchema.parse({ ...base, socials: { instagram: "@shop", x: "" } });
    expect(ok.socials).toEqual({ instagram: "https://instagram.com/shop", x: undefined });
    const bad = saveDigitalProfileSchema.safeParse({ ...base, socials: { facebook: "https://evil.example" } });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.path).toEqual(["socials", "facebook"]);
  });
  it("custom links: https only, max 30", () => {
    expect(saveDigitalProfileSchema.safeParse({ ...base, customLinks: [{ id: "abcd1", label: "Shop", url: "javascript:alert(1)" }] }).success).toBe(false);
    expect(saveDigitalProfileSchema.parse({ ...base, customLinks: [{ id: "abcd1", label: "Shop", url: "laptoprefix.in" }] }).customLinks[0]!.url).toBe("https://laptoprefix.in");
    const many = Array.from({ length: 31 }, (_, i) => ({ id: `link${i}`, label: "x", url: "https://a.co" }));
    expect(saveDigitalProfileSchema.safeParse({ ...base, customLinks: many }).success).toBe(false);
  });
  it("QR logos must be small images (no remote URLs)", () => {
    expect(qrStyleSchema.safeParse({ logo: { src: "https://evil.example/x.png" } }).success).toBe(false);
    expect(qrStyleSchema.safeParse({ logo: { src: "/brand/mark.webp" } }).success).toBe(true);
    expect(qrStyleSchema.safeParse({ logo: { src: "data:image/png;base64,AAAA" } }).success).toBe(true);
  });
  it("QR designs and digital profiles are for the business (admin) only — not staff or dealers", () => {
    for (const c of ["listMyQrDesigns", "saveQrDesign", "deleteQrDesign", "getMyDigitalProfile", "saveDigitalProfile"]) expect(COMMANDS[c]?.access).toEqual({ kind: "user", roles: ["admin"] });
    expect(saveQrDesignSchema.safeParse({ name: "x", type: "website", fields: {}, payload: "", style: {}, clientRequestId: "req_1234567890" }).success).toBe(false);
  });
});

describe("undo / redo", () => {
  it("steps back and forward; rapid edits of one field merge into one step", () => {
    const { result } = renderHook(() => useHistory(0, 10_000));
    act(() => result.current.set(1));
    act(() => result.current.set(2, "slider"));
    act(() => result.current.set(3, "slider"));
    expect(result.current.value).toBe(3);
    act(() => result.current.undo());
    expect(result.current.value).toBe(1);
    act(() => result.current.redo());
    expect(result.current.value).toBe(3);
    act(() => result.current.reset(0));
    expect(result.current.value).toBe(0);
    expect(result.current.canUndo).toBe(true);
  });
});

describe("profile card", () => {
  const labels = { call: "Call", whatsapp: "WhatsApp", email: "Email", website: "Website", save: "Save contact", share: "Share", copy: "Copy link", copied: "Copied", qr: "QR", downloadQr: "Download QR" };
  const p = { username: "ravi-k", displayName: "TEST – Claude – delete me", designation: null, company: null, about: null, photoUrl: null, coverUrl: null, phone: "+919876543210", whatsapp: null, email: "a@b.co", website: null };
  it("shows only configured socials and the custom links, in order", () => {
    render(<DigitalProfileCard p={{ ...p, socials: { instagram: "https://instagram.com/shop", telegram: "https://t.me/shop" }, customLinks: [{ id: "l1", label: "Book", url: "https://laptoprefix.in/book", icon: "calendar" }, { id: "l2", label: "Maps", url: "https://maps.google.com", icon: "googlemaps" }] }} labels={labels} />);
    expect(screen.getByRole("link", { name: "Instagram" })).toHaveAttribute("href", "https://instagram.com/shop");
    expect(screen.getByRole("link", { name: "Telegram" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "YouTube" })).toBeNull();
    expect(screen.getAllByRole("link").map((a) => a.textContent?.trim()).filter((x) => x === "Book" || x === "Maps")).toEqual(["Book", "Maps"]);
  });
  it("button toggles hide Call / Email / Save / Share", () => {
    render(<DigitalProfileCard p={{ ...p, buttons: { call: false, whatsapp: true, email: false, website: true, save: false, share: false } }} labels={labels} />);
    expect(screen.queryByRole("link", { name: /Call/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /a@b.co/ })).toBeNull();
    expect(screen.queryByText("Save contact")).toBeNull();
    expect(screen.queryByTestId("profile-share")).toBeNull();
    expect(screen.getByTestId("profile-copy")).toBeInTheDocument();
  });
  it("applies the template", () => {
    render(<DigitalProfileCard p={{ ...p, theme: TEMPLATE_PRESETS.midnight }} labels={labels} />);
    expect(screen.getByTestId("digital-profile")).toHaveAttribute("data-template", "midnight");
  });
});

describe("QR Studio", () => {
  it("switching type shows that type's fields; saving sends the built content", async () => {
    renderWithProviders(<QrStudio />);
    fireEvent.click(screen.getByTestId("qr-type-wifi"));
    fireEvent.change(screen.getByTestId("qr-field-ssid"), { target: { value: "ShopWiFi" } });
    fireEvent.change(screen.getByTestId("qr-field-password"), { target: { value: "secret123" } });
    await waitFor(() => expect(screen.getByTestId("qr-payload")).toHaveTextContent("WIFI:T:WPA;S:ShopWiFi;P:secret123;;"));
    fireEvent.click(screen.getByTestId("qr-save"));
    await waitFor(() => expect(state.commands.find((c) => c.name === "saveQrDesign")?.input).toMatchObject({ type: "wifi", payload: "WIFI:T:WPA;S:ShopWiFi;P:secret123;;", fields: { ssid: "ShopWiFi", password: "secret123" } }));
  });
  it("undo restores the previous type; download waits for the scan check", async () => {
    renderWithProviders(<QrStudio />);
    fireEvent.click(screen.getByTestId("qr-type-email"));
    expect(screen.getByTestId("qr-type-email")).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByTestId("qr-undo"));
    expect(screen.getByTestId("qr-type-business")).toHaveAttribute("aria-checked", "true");
    await waitFor(() => expect(screen.getByTestId("qr-scan-status")).toHaveTextContent("Scannable"));
    expect(screen.getByTestId("qr-download")).not.toBeDisabled();
  });
});
