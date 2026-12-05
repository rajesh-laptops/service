"use client";

import { LogOutIcon } from "lucide-react";
import { useShell } from "@/components/layouts/shell-context";
import { Avatar } from "@/components/ui/avatar";
import { Tooltip } from "@/components/ui/tooltip";
import { useAuth } from "@/features/auth/auth-provider";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

export function SidebarUser({ collapsed = false }: { collapsed?: boolean }) {
  const t = useTranslation();
  const { setSignOutOpen } = useShell();
  const { profile } = useAuth();
  const name = profile?.displayName ?? "…";
  return (
    <div className={cn("flex items-center gap-3 rounded-lg bg-sidebar-accent/60 p-2.5", collapsed && "flex-col p-2")}>
      <Avatar name={name} className="size-8" fallbackClassName="bg-primary text-white" />
      {collapsed ? null : (
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-sidebar-accent-foreground" data-testid="sidebar-user-name">{name}</p>
          <p className="truncate text-[11px] text-sidebar-muted">{profile ? t(`roles.${profile.role}`) : ""}</p>
        </div>
      )}
      <Tooltip content={t("shell.signOut")} side={collapsed ? "right" : "top"}>
        <button type="button" onClick={() => setSignOutOpen(true)} aria-label={t("shell.signOut")} className="flex size-8 shrink-0 items-center justify-center rounded-md text-sidebar-muted transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-active focus-visible:outline-none">
          <LogOutIcon className="size-4" aria-hidden="true" />
        </button>
      </Tooltip>
    </div>
  );
}
