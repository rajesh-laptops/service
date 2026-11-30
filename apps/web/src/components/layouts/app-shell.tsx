"use client";

import type { ReactNode } from "react";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { DemoBanner } from "@/components/feedback/demo-banner";
import {
  AppSidebar,
  SIDEBAR_COLLAPSED_WIDTH,
  SIDEBAR_WIDTH,
} from "@/components/navigation/app-sidebar";
import { AppTopbar } from "@/components/navigation/app-topbar";
import { MobileNavigation } from "@/components/navigation/mobile-navigation";
import { useTranslation } from "@/lib/i18n/provider";
import { ShellProvider, useShell } from "./shell-context";

function ShellFrame({ children }: { children: ReactNode }) {
  const t = useTranslation();
  const { collapsed, signOutOpen, setSignOutOpen } = useShell();
  return (
    <div
      className="min-h-dvh bg-background"
      style={{
        ["--sidebar-width" as string]: `${collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_WIDTH}px`,
      }}
    >
      <a
        href="#main-content"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t("shell.skipToContent")}
      </a>
      <AppSidebar />
      <MobileNavigation />
      <div className="flex min-h-dvh min-w-0 flex-col transition-[padding] duration-200 ease-out lg:pl-(--sidebar-width)">
        <AppTopbar />
        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 outline-none">
          <div className="mx-auto w-full max-w-[1440px] px-4 pt-4 sm:px-6 lg:px-8 empty:hidden">
            <DemoBanner />
          </div>
          {children}
        </main>
      </div>
      <ConfirmDialog
        open={signOutOpen}
        onOpenChange={setSignOutOpen}
        title={t("shell.signOutUnavailable")}
        description={t("shell.signOutUnavailableDescription")}
        confirmLabel={t("common.close")}
      />
    </div>
  );
}

/** Admin application shell: sidebar (desktop rail / mobile drawer), topbar and content area. */
export function AppShell({
  initialCollapsed,
  children,
}: {
  initialCollapsed: boolean;
  children: ReactNode;
}) {
  return (
    <ShellProvider initialCollapsed={initialCollapsed}>
      <ShellFrame>{children}</ShellFrame>
    </ShellProvider>
  );
}
