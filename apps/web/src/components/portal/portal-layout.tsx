import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import type { UserRole } from "@lsc/constants";
import { diagnoseAdminConfig } from "@lsc/server";
import { AppShell } from "@/components/layouts/app-shell";
import { SIDEBAR_COOKIE } from "@/config/shell";
import { adminRouteAccess, type Portal } from "@/config/navigation";
import { requirePortal } from "@/lib/session/server";
import { DevicePolicyGuard } from "./device-policy-guard";
import { ServerSetupRequired } from "./server-setup-required";

/** Server component: authorizes the request (role + route permission) before any portal UI is rendered. */
export async function PortalLayout({ portal, roles, path, children }: { portal: Portal; roles: readonly UserRole[]; path: string; children: ReactNode }) {
  const requestedPath = ((await headers()).get("x-pathname") ?? "").split("?")[0];
  if (requestedPath === `/${portal}/login`) {
    return <>{children}</>;
  }
  const caller = await requirePortal(roles, path);
  if (caller === "server_not_configured") return <ServerSetupRequired problems={diagnoseAdminConfig().problems} />;
  if (portal === "admin" && caller.role === "staff" && requestedPath) {
    const reqAccess = adminRouteAccess(requestedPath);
    if (reqAccess?.adminOnly || (reqAccess?.permission && !caller.permissions.includes(reqAccess.permission))) {
      redirect("/staff/dashboard");
    }
  }
  const collapsed = (await cookies()).get(SIDEBAR_COOKIE)?.value === "1";
  return (
    <AppShell portal={portal} permissions={caller.role === "staff" ? caller.permissions : null} initialCollapsed={collapsed}>
      <DevicePolicyGuard />
      {children}
    </AppShell>
  );
}
