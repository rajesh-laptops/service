"use client";

import { useShell } from "@/components/layouts/shell-context";
import { cn } from "@/lib/utils";
import { Brand } from "./brand";
import { SidebarNav } from "./sidebar-nav";
import { SidebarUser } from "./sidebar-user";

export const SIDEBAR_WIDTH = 250;
export const SIDEBAR_COLLAPSED_WIDTH = 76;

/** Shared sidebar body, used by the desktop rail and the mobile drawer. */
export function SidebarContent({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-sidebar-border px-4",
          collapsed && "justify-center px-0",
        )}
      >
        <Brand collapsed={collapsed} />
      </div>
      <div
        className={cn(
          "scrollbar-thin flex-1 overflow-y-auto overflow-x-hidden py-4",
          collapsed ? "px-3" : "px-3",
        )}
      >
        <SidebarNav collapsed={collapsed} onNavigate={onNavigate} />
      </div>
      <div className="shrink-0 border-t border-sidebar-border p-3">
        <SidebarUser collapsed={collapsed} />
      </div>
    </div>
  );
}

/** Desktop sidebar (≥ lg). Width animates between 250px and 76px. */
export function AppSidebar() {
  const { collapsed } = useShell();
  return (
    <aside
      data-testid="app-sidebar"
      data-collapsed={collapsed}
      style={{ width: collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_WIDTH }}
      className="fixed inset-y-0 left-0 z-30 hidden overflow-hidden transition-[width] duration-200 ease-out lg:block"
    >
      <SidebarContent collapsed={collapsed} />
    </aside>
  );
}
