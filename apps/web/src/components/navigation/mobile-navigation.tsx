"use client";

import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useShell } from "@/components/layouts/shell-context";
import { useTranslation } from "@/lib/i18n/provider";
import { SidebarContent } from "./app-sidebar";

/** Drawer navigation for screens below the lg breakpoint. Closes automatically on navigation. */
export function MobileNavigation() {
  const t = useTranslation();
  const { mobileOpen, setMobileOpen } = useShell();
  return (
    <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
      <SheetContent
        side="left"
        className="border-sidebar-border p-0 lg:hidden"
        hideClose
        data-testid="mobile-navigation"
        onOpenAutoFocus={(e) => {
          // Start keyboard focus on the current page's link rather than the first control.
          const current = (e.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>(
            'a[aria-current="page"]',
          );
          if (current) {
            e.preventDefault();
            current.focus();
          }
        }}
      >
        <SheetTitle className="sr-only">{t("nav.mainNavigation")}</SheetTitle>
        <SheetDescription className="sr-only">{t("app.description")}</SheetDescription>
        <SidebarContent onNavigate={() => setMobileOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
