"use client";

import { LogOutIcon } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Tooltip } from "@/components/ui/tooltip";
import { useShell } from "@/components/layouts/shell-context";
import { getPreviewSession } from "@/lib/auth/session";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

export function SidebarUser({ collapsed = false }: { collapsed?: boolean }) {
  const t = useTranslation();
  const { setSignOutOpen } = useShell();
  const session = getPreviewSession();
  const name = session.displayName ?? t("shell.signedOutUser");

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-lg bg-sidebar-accent/60 p-2.5",
        collapsed && "flex-col p-2",
      )}
    >
      <Avatar name={t("nav.admin")} className="size-8" fallbackClassName="bg-primary text-white" />
      {collapsed ? null : (
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-white">{name}</p>
          <p className="truncate text-[11px] text-sidebar-muted">{t("shell.authPending")}</p>
        </div>
      )}
      <Tooltip content={t("shell.signOut")} side={collapsed ? "right" : "top"}>
        <button
          type="button"
          onClick={() => setSignOutOpen(true)}
          aria-label={t("shell.signOut")}
          className="flex size-8 shrink-0 items-center justify-center rounded-md text-sidebar-muted transition-colors hover:bg-sidebar-accent hover:text-white focus-visible:ring-2 focus-visible:ring-sidebar-active focus-visible:outline-none"
        >
          <LogOutIcon className="size-4" aria-hidden="true" />
        </button>
      </Tooltip>
    </div>
  );
}
