"use client";

import { LogOutIcon, UserCircleIcon } from "lucide-react";
import Link from "next/link";
import { useShell } from "@/components/layouts/shell-context";
import { Avatar } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/features/auth/auth-provider";
import { useTranslation } from "@/lib/i18n/provider";

export function ProfileMenu() {
  const t = useTranslation();
  const { setSignOutOpen, portal } = useShell();
  const { profile } = useAuth();
  const name = profile?.displayName ?? "…";
  const profileHref = portal === "admin" ? "/admin/settings" : `/${portal}/profile`;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger aria-label={t("shell.profile")} data-testid="profile-menu" className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
        <Avatar name={name} className="size-8" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="py-2 font-normal">
          <p className="text-sm font-semibold text-foreground">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{profile?.email ?? profile?.phone ?? ""}{profile ? ` · ${t(`roles.${profile.role}`)}` : ""}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={profileHref}>
            <UserCircleIcon /> {t("shell.profile")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setSignOutOpen(true)} variant="destructive">
          <LogOutIcon /> {t("shell.signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
