import { COMMANDS } from "@lsc/server";
import { setAuditLogHiddenSchema } from "@lsc/validation";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as ApiClient from "@/lib/api/client";
import type * as Ops from "@/features/admin/operations";
import { renderWithProviders } from "../setup/render";

/* Real components; only live data, auth and the command API are replaced. */
const state = vi.hoisted(() => ({
  role: "admin" as string,
  photos: [] as unknown[],
  intake: null as unknown,
  audit: [] as unknown[],
  docPaths: [] as (string | null)[],
  commands: [] as { name: string; input: unknown }[],
}));
const ts = (ms: number) => ({ toDate: () => new Date(ms), toMillis: () => ms });

vi.mock("@/features/auth/auth-provider", () => ({ useAuth: () => ({ profile: { uid: "u1", role: state.role, permissions: ["audit.view"], displayName: "Owner" }, getToken: async () => null }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/admin" }));
vi.mock("@/features/admin/operations", async (orig) => ({ ...(await orig<typeof Ops>()), useReady: () => ({ ready: true }) }));
vi.mock("@/lib/data/firestore-hooks", () => ({
  useLiveCollection: (path: string | null) => (path?.endsWith("/photos") ? { status: "success", data: state.photos } : path === "auditLogs" ? { status: "success", data: state.audit } : { status: "success", data: [] }),
  useStaffProfiles: () => ({ status: "success", data: [] }), useLiveDoc: (path: string | null) => {
    state.docPaths.push(path);
    return path?.startsWith("serviceIntake/") ? { status: "success", data: state.intake } : { status: "success", data: null };
  },
}));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof ApiClient>()),
  runCommand: vi.fn(async (name: string, input: unknown) => {
    state.commands.push({ name, input });
    return { ok: true, data: {} };
  }),
}));

import { AdminActivityLogs } from "@/features/admin/business";
import { RepairPhotos } from "@/features/services/repair-photos";

beforeEach(() => {
  state.role = "admin";
  state.photos = [];
  state.intake = null;
  state.audit = [];
  state.docPaths = [];
  state.commands = [];
});

describe("registration photos are visible on the repair", () => {
  const A = "/api/media/customers/pending/req1/intake/1-a.jpg";
  const B = "/api/media/customers/pending/req1/intake/2-b.jpg";

  it("shows photos saved in the gallery plus older intake-only photos, each once", () => {
    state.photos = [{ id: "p1", serviceId: "s1", url: A, category: "condition", caption: "At registration", uploadedBy: { uid: "u1", name: "Owner", role: "admin" }, removed: false, createdAt: ts(1) }];
    state.intake = { photos: [A, B], receivedBy: "Owner", receivedByUid: "u1", receivedAt: ts(1) };
    renderWithProviders(<RepairPhotos serviceId="s1" canAdd />);
    const imgs = within(screen.getByTestId("repair-photos")).getAllByRole("img").map((i) => i.getAttribute("src"));
    expect(imgs.filter((s) => s === A)).toHaveLength(1);
    expect(imgs).toContain(B);
  });

  it("staff see them too", () => {
    state.role = "staff";
    state.intake = { photos: [B], receivedBy: "Ravi" };
    renderWithProviders(<RepairPhotos serviceId="s1" canAdd />);
    expect(within(screen.getByTestId("repair-photos")).getAllByRole("img").map((i) => i.getAttribute("src"))).toContain(B);
  });

  it("dealers never read the private intake record", () => {
    state.role = "dealer";
    state.intake = { photos: [B] };
    renderWithProviders(<RepairPhotos serviceId="s1" canAdd />);
    expect(state.docPaths.some((p) => p?.startsWith("serviceIntake/"))).toBe(false);
  });
});

describe("Activity log delete", () => {
  const entry = (id: string, extra: Record<string, unknown> = {}) => ({ id, action: "service.status", actor: { uid: "u1", name: "Owner", role: "admin" }, targetType: "serviceJob", targetId: "s1", summary: `Summary ${id}`, reason: null, requestId: null, at: ts(Date.UTC(2026, 11, 8)), ...extra });

  it("admin deletes an entry after confirming; it is hidden, not erased", async () => {
    state.audit = [entry("a1"), entry("a2", { hidden: true, hiddenBy: { name: "Owner" } })];
    renderWithProviders(<AdminActivityLogs />);
    expect(screen.queryAllByText("Summary a2")).toHaveLength(0);
    fireEvent.click(screen.getAllByTestId("audit-delete-a1")[0]!);
    fireEvent.click((await screen.findAllByTestId("audit-delete-a1-confirm"))[0]!);
    await waitFor(() => expect(state.commands).toContainEqual({ name: "setAuditLogHidden", input: { auditId: "a1", hidden: true } }));
  });

  it("'Show deleted' lists hidden entries with Restore", async () => {
    state.audit = [entry("a1"), entry("a2", { hidden: true, hiddenBy: { name: "Owner" } })];
    renderWithProviders(<AdminActivityLogs />);
    fireEvent.click(screen.getByTestId("audit-show-deleted"));
    expect((await screen.findAllByText("Summary a2")).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByTestId("audit-restore-a2")[0]!);
    await waitFor(() => expect(state.commands).toContainEqual({ name: "setAuditLogHidden", input: { auditId: "a2", hidden: false } }));
  });

  it("only the admin can use it", () => {
    expect(COMMANDS.setAuditLogHidden?.access).toEqual({ kind: "user", roles: ["admin"] });
    expect(setAuditLogHiddenSchema.safeParse({ auditId: "abc123", hidden: true }).success).toBe(true);
  });
});
