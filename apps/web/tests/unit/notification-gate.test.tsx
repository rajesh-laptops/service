import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationGate } from "@/features/notifications/notification-gate";
import { deviceSupport, requestNotificationPermission } from "@/lib/notifications/device";
import { renderWithProviders } from "../setup/render";

const profile = { current: { uid: "u1", role: "staff" } as { uid: string; role: string } | null };
vi.mock("@/features/auth/auth-provider", () => ({ useAuth: () => ({ profile: profile.current }) }));
vi.mock("@/lib/firebase/client", () => ({ getFirebaseApp: () => ({}) }));
vi.mock("@/lib/api/client", () => ({ runCommand: vi.fn(async () => ({ ok: true, data: {} })) }));

function installNotification(permission: NotificationPermission, onRequest?: () => NotificationPermission) {
  const N = { permission, requestPermission: vi.fn(async () => (N.permission = onRequest ? onRequest() : N.permission)) };
  Object.defineProperty(window, "Notification", { value: N, configurable: true, writable: true });
  Object.defineProperty(navigator, "serviceWorker", { value: { register: vi.fn(() => new Promise(() => {})) }, configurable: true });
  return N;
}

describe("role notifications", () => {
  beforeEach(() => {
    profile.current = { uid: "u1", role: "staff" };
    Object.defineProperty(window, "matchMedia", { value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), configurable: true });
  });
  afterEach(() => {
    delete (window as { Notification?: unknown }).Notification;
  });

  it("reports unsupported browsers and never throws when asking", async () => {
    delete (window as { Notification?: unknown }).Notification;
    expect(await requestNotificationPermission()).toBe("unsupported");
  });

  it("shows a mandatory enable banner for staff and asks the browser on tap", async () => {
    const N = installNotification("default", () => "granted");
    expect(deviceSupport()).toBe("ok");
    renderWithProviders(<NotificationGate />);
    const button = await screen.findByTestId("enable-notifications");
    await userEvent.click(button);
    expect(N.requestPermission).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByTestId("notification-gate")).not.toBeInTheDocument());
  });

  it("explains how to unblock when permission was denied", async () => {
    installNotification("denied");
    renderWithProviders(<NotificationGate />);
    expect(await screen.findByText("Notifications are blocked on this device")).toBeInTheDocument();
    expect(screen.queryByTestId("enable-notifications")).not.toBeInTheDocument();
  });

  it("is hidden once allowed, and never shown to customers", async () => {
    installNotification("granted");
    const { unmount } = renderWithProviders(<NotificationGate />);
    await new Promise((r) => setTimeout(r, 10));
    expect(screen.queryByTestId("notification-gate")).not.toBeInTheDocument();
    unmount();
    installNotification("default");
    profile.current = { uid: "c1", role: "customer" };
    renderWithProviders(<NotificationGate />);
    await new Promise((r) => setTimeout(r, 10));
    expect(screen.queryByTestId("notification-gate")).not.toBeInTheDocument();
  });

  it("shows the required work alerts banner for admin and dealer accounts too", async () => {
    installNotification("default");
    for (const role of ["admin", "dealer"] as const) {
      profile.current = { uid: `${role}-1`, role };
      const { unmount } = renderWithProviders(<NotificationGate />);
      expect(await screen.findByText("Turn on notifications to continue getting work alerts.")).toBeInTheDocument();
      expect(screen.getByTestId("enable-notifications")).toBeInTheDocument();
      unmount();
    }
  });
});
