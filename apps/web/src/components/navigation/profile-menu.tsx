"use client";

import { LogOutIcon, SettingsIcon, ShieldCheckIcon } from "lucide-react";
import Link from "next/link";
import { useShell } from "@/components/layouts/shell-context";
import { Avatar } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getPreviewSession } from "@/lib/auth/session";
import { useTranslation } from "@/lib/i18n/provider";

export function ProfileMenu() {
  const t = useTranslation();
  const { setSignOutOpen } = useShell();
  const session = getPreviewSession();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("shell.profile")}
        data-testid="profile-menu"
        className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <Avatar name={t("nav.admin")} className="size-8" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="py-2 font-normal">
          <p className="text-sm font-semibold text-foreground">
            {session.displayName ?? t("shell.signedOutUser")}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("shell.administrator")} · {t("shell.authPending")}
          </p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/admin/settings/security">
            <ShieldCheckIcon /> {t("shell.accountSettings")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/admin/settings">
            <SettingsIcon /> {t("nav.items.settings")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setSignOutOpen(true)}>
          <LogOutIcon /> {t("shell.signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
