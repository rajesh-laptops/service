import { vi } from "vitest";

export const navigationState = {
  pathname: "/admin/dashboard",
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() },
};

export function setPathname(pathname: string): void {
  navigationState.pathname = pathname;
}
