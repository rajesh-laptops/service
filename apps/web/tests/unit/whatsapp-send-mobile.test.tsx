/**
 * WhatsApp Business click-to-chat on phones and computers (real composer):
 * Android opens the WhatsApp Business app itself; iPhone/computer use wa.me; amounts are checked
 * before sending and a failed check shows the real reason with Retry (never "Waiting…" forever);
 * nothing ever claims a message was sent.
 */
import type { ServiceJobDoc } from "@lsc/shared-types";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as ApiClient from "@/lib/api/client";
import { renderWithProviders } from "../setup/render";

const state = vi.hoisted(() => ({
  balance: [] as unknown[], // responses for getOrderBalance, in order (last one repeats)
  commands: [] as { name: string; input: unknown }[],
}));
vi.mock("@/features/auth/auth-provider", () => ({ useAuth: () => ({ profile: { uid: "s1", role: "staff", permissions: ["services.view"], displayName: "TEST – Claude – delete me" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/staff/dashboard" }));
vi.mock("@/lib/data/firestore-hooks", () => ({
  useLiveCollection: () => ({ status: "success", data: [] }),
  useStaffProfiles: () => ({ status: "success", data: [] }),
  useLiveDoc: () => ({ status: "success", data: null }),
}));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof ApiClient>()),
  runCommand: vi.fn(async (name: string, input: unknown) => {
    state.commands.push({ name, input });
    if (name === "getOrderBalance") return (state.balance.length > 1 ? state.balance.shift() : state.balance[0]) as never;
    return { ok: true, data: {} };
  }),
}));

import { WhatsAppComposer } from "@/features/repairs/whatsapp";

const ok500 = { ok: true, data: { source: "repair", totalPaise: 50_000, receivedPaise: 0, balancePaise: 50_000, expectedDelivery: null, checkedAtMs: 1 } };
const job = {
  id: "j129",
  code: "SRV-129",
  repairId: "RLR-129",
  customerName: "TEST – Claude – delete me",
  customerPhone: "+91 98765 43210",
  laptop: { brand: "Dell", model: "Latitude 5290", serialNumber: null },
  problemDescription: "Keyboard not working",
  problems: [],
  status: "READY_FOR_DELIVERY",
  estimatedAmountPaise: 50_000,
  finance: { chargesTotalPaise: 50_000, netPaidPaise: 0 },
} as unknown as ServiceJobDoc;

const UA = {
  android: "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1",
};
const realUA = navigator.userAgent;
const setUA = (ua: string) => Object.defineProperty(window.navigator, "userAgent", { value: ua, configurable: true });
const open = (initialTemplate: "ready" | "received" = "ready") =>
  renderWithProviders(<WhatsAppComposer job={job} serviceId="j129" open onOpenChange={() => undefined} initialTemplate={initialTemplate} />);
const text = () => (screen.getByTestId("wa-text") as HTMLTextAreaElement).value;

beforeEach(() => {
  state.commands = [];
  state.balance = [ok500];
  Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => undefined) } });
});
afterEach(() => {
  setUA(realUA);
  vi.useRealTimers();
});

describe("Android", () => {
  it("opens the WhatsApp Business app itself, with the full message, falling back to wa.me", async () => {
    setUA(UA.android);
    open();
    await waitFor(() => expect(screen.getByTestId("wa-open").getAttribute("href")).toBeTruthy());
    const href = screen.getByTestId("wa-open").getAttribute("href")!;
    expect(href.startsWith("intent://send/?phone=919876543210&text=")).toBe(true);
    expect(href).toContain(";package=com.whatsapp.w4b;");
    const msg = decodeURIComponent(href.split("&text=")[1]!.split("#Intent")[0]!);
    expect(msg).toBe(text().trim());
    for (const part of ["RLR-129", "Dell Latitude 5290", "₹500"]) expect(msg).toContain(part);
    const fallback = decodeURIComponent(href.split("S.browser_fallback_url=")[1]!.split(";end")[0]!);
    expect(fallback).toBe(`https://wa.me/919876543210?text=${encodeURIComponent(text().trim())}`);
    expect(screen.queryByTestId("wa-web")).toBeNull(); // no WhatsApp Web button on a phone
    expect(screen.getByTestId("wa-account-note").textContent).toContain("+91 91824 57516");
  });
});

describe("iPhone", () => {
  it("uses wa.me with the encoded message, copies it as a backup, and says it is not sent", async () => {
    setUA(UA.iphone);
    open();
    await waitFor(() => expect(screen.getByTestId("wa-open").getAttribute("href")).toBeTruthy());
    const a = screen.getByTestId("wa-open");
    expect(a.getAttribute("href")).toBe(`https://wa.me/919876543210?text=${encodeURIComponent(text().trim())}`);
    expect(a.getAttribute("target")).toBe("_blank");
    fireEvent.click(a);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(text());
    const status = screen.getByTestId("wa-opened-status").textContent!;
    expect(status).toMatch(/not sent/);
    expect(status).not.toMatch(/message sent|delivered/i);
    expect(screen.getByTestId("wa-wrong-account-help").textContent).toMatch(/iPhone decides which WhatsApp app/);
  });

  it("if WhatsApp doesn't open (page still in front), shows how to paste it in WhatsApp Business", async () => {
    setUA(UA.iphone);
    open();
    await waitFor(() => expect(screen.getByTestId("wa-open").getAttribute("href")).toBeTruthy());
    vi.useFakeTimers();
    fireEvent.click(screen.getByTestId("wa-open"));
    act(() => vi.advanceTimersByTime(2600));
    expect(screen.getByTestId("wa-not-opened").textContent).toMatch(/message is copied/);
  });
});

describe("amount check (the 'Waiting for the latest amounts…' bug)", () => {
  it("a failed check shows the real reason and Retry — then sends with the checked amount", async () => {
    state.balance = [
      { ok: false, error: { code: "INTERNAL", rule: "NETWORK", message: "Network request failed." } },
      { ok: false, error: { code: "FORBIDDEN", message: "You don't have permission to view repairs." } },
      ok500,
    ];
    open();
    // First failure is retried automatically; the second shows its reason (not "Waiting…").
    await waitFor(() => expect(screen.getByTestId("wa-phone-status").textContent).toMatch(/Couldn't check the latest amounts: You don't have permission/));
    expect(screen.getByTestId("wa-phone-status").textContent).not.toMatch(/Waiting/);
    expect(screen.getByTestId("wa-open").hasAttribute("disabled")).toBe(true);
    expect(screen.getByTestId("wa-copy").hasAttribute("disabled")).toBe(true); // unchecked amounts can't be copied either
    fireEvent.click(screen.getByTestId("wa-balance-refresh"));
    await waitFor(() => expect(screen.getByTestId("wa-open").getAttribute("href")).toBeTruthy());
    expect(screen.getByTestId("wa-checks").textContent).toBe("✓ Checked: +91 98765 43210 · RLR-129 · Dell Latitude 5290 · balance ₹500");
    expect(state.commands.filter((c) => c.name === "getOrderBalance")).toHaveLength(3);
  });

  it("while checking, says so (with no stale amount sent)", () => {
    state.balance = [new Promise(() => undefined)] as never; // never answers in this test
    open();
    expect(screen.getByTestId("wa-phone-status").textContent).toBe("Checking the latest amounts…");
    expect(screen.getByTestId("wa-open").hasAttribute("disabled")).toBe(true);
  });
});

describe("details are checked before the message is generated", () => {
  it("missing laptop model blocks sending with a clear reason", () => {
    renderWithProviders(<WhatsAppComposer job={{ ...job, laptop: { brand: "", model: "", serialNumber: null } } as never} serviceId="j129" open onOpenChange={() => undefined} initialTemplate="received" />);
    expect(screen.getByTestId("wa-phone-status").textContent).toMatch(/laptop brand\/model is missing/);
    expect(screen.getByTestId("wa-open").hasAttribute("disabled")).toBe(true);
  });

  it("invalid customer mobile blocks sending", () => {
    renderWithProviders(<WhatsAppComposer job={{ ...job, customerPhone: "12345" } as never} serviceId="j129" open onOpenChange={() => undefined} initialTemplate="received" />);
    expect(screen.getByTestId("wa-phone-status").textContent).toMatch(/isn't a valid 10-digit/);
    expect(screen.getByTestId("wa-open").getAttribute("href")).toBeNull();
  });
});

describe("service charges note option", () => {
  it("is on for 'received', can be switched off, and can be added to any message", async () => {
    open("received");
    const box = () => screen.getByTestId("wa-service-note").querySelector("input")! as HTMLInputElement;
    expect(box().checked).toBe(true);
    expect(text().startsWith("*Laptop Service Charges*")).toBe(true);
    expect(text()).toContain("₹1,500 (without repair approval)");
    expect(text()).toContain("₹300 (if the customer declines repair after diagnosis)");
    expect(screen.getByTestId("wa-open").getAttribute("href")).toContain(encodeURIComponent("*Laptop Service Charges*"));
    fireEvent.click(box());
    expect(box().checked).toBe(false);
    expect(text()).not.toContain("Laptop Service Charges");
    expect(text().startsWith("Dear ")).toBe(true);
    // 'ready' is off by default; ticking it adds the note once.
    fireEvent.click(screen.getByTestId("wa-template-ready"));
    await waitFor(() => expect(box().checked).toBe(false));
    fireEvent.click(box());
    await waitFor(() => expect(text().match(/Laptop Service Charges/g)).toHaveLength(1));
  });

  it("deleting the note by hand in the message unticks the option", () => {
    open("received");
    const ta = screen.getByTestId("wa-text") as HTMLTextAreaElement;
    const withoutNote = ta.value.slice(ta.value.indexOf("Dear "));
    fireEvent.change(ta, { target: { value: withoutNote } });
    expect((screen.getByTestId("wa-service-note").querySelector("input") as HTMLInputElement).checked).toBe(false);
    expect(text()).toBe(withoutNote);
  });
});

