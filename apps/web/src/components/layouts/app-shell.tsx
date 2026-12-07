"use client";

import type { ReactNode } from "react";
import type { Permission } from "@lsc/constants";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { AppSidebar, SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_WIDTH } from "@/components/navigation/app-sidebar";
import { AppTopbar } from "@/components/navigation/app-topbar";
import { MobileNavigation } from "@/components/navigation/mobile-navigation";
import { MobileTabBar } from "@/components/navigation/mobile-tab-bar";
import { filterNavForPermissions, NAVIGATION, type Portal } from "@/config/navigation";
import { useAuth } from "@/features/auth/auth-provider";
import { NotificationGate } from "@/features/notifications/notification-gate";
import { useTranslation } from "@/lib/i18n/provider";
import { ShellProvider, useShell } from "./shell-context";

function ShellFrame({ children }: { children: ReactNode }) {
  const t = useTranslation();
  const { signOut } = useAuth();
  const { collapsed, signOutOpen, setSignOutOpen } = useShell();
  return (
    <div className="min-h-dvh bg-background" style={{ ["--sidebar-width" as string]: `${collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_WIDTH}px` }}>
      <a href="#main-content" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        {t("shell.skipToContent")}
      </a>
      <AppSidebar />
      <MobileNavigation />
      <div className="flex min-h-dvh min-w-0 flex-col transition-[padding] duration-200 ease-out lg:pl-(--sidebar-width)">
        <AppTopbar />
        <NotificationGate />
        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] outline-none lg:pb-0">
          {children}
        </main>
      </div>
      <MobileTabBar />
      <ConfirmDialog open={signOutOpen} onOpenChange={setSignOutOpen} title={t("shell.signOutConfirm")} description={t("shell.signOutDescription")} confirmLabel={t("shell.signOut")} cancelLabel={t("common.cancel")} onConfirm={() => void signOut()} />
    </div>
  );
}

/**
 * Portal application shell (sidebar, topbar, mobile drawer). Navigation shown to staff is filtered by
 * their permissions for usability only — every page and command is authorized on the server.
 */
export function AppShell({ portal, permissions, initialCollapsed, children }: { portal: Portal; permissions?: readonly Permission[] | null; initialCollapsed: boolean; children: ReactNode }) {
  const navigation = filterNavForPermissions(NAVIGATION[portal], permissions);
  return (
    <ShellProvider portal={portal} navigation={navigation} initialCollapsed={initialCollapsed}>
      <ShellFrame>{children}</ShellFrame>
    </ShellProvider>
  );
}
