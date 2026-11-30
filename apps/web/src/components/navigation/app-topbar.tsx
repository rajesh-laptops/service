"use client";

import { MenuIcon, PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
import { useShell } from "@/components/layouts/shell-context";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { useTranslation } from "@/lib/i18n/provider";
import { Breadcrumbs, usePageTitle } from "./breadcrumbs";
import { GlobalSearch } from "./global-search";
import { LanguageSwitcher } from "./language-switcher";
import { NotificationButton } from "./notification-button";
import { ProfileMenu } from "./profile-menu";
import { ThemeSwitcher } from "./theme-switcher";

export function AppTopbar() {
  const t = useTranslation();
  const { collapsed, toggleCollapsed, setMobileOpen } = useShell();
  const title = usePageTitle();
  const collapseLabel = collapsed ? t("shell.expandSidebar") : t("shell.collapseSidebar");

  return (
    <header
      data-testid="app-topbar"
      className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-2 border-b border-border bg-card/85 px-4 backdrop-blur supports-[backdrop-filter]:bg-card/75 sm:gap-3 sm:px-6"
    >
      <Button
        variant="ghost"
        size="icon"
        className="-ml-2 text-muted-foreground lg:hidden"
        aria-label={t("shell.openNavigation")}
        data-testid="mobile-nav-trigger"
        onClick={() => setMobileOpen(true)}
      >
        <MenuIcon className="size-5" />
      </Button>
      <Tooltip content={collapseLabel} side="bottom">
        <Button
          variant="ghost"
          size="icon"
          className="-ml-2 hidden text-muted-foreground lg:inline-flex"
          aria-label={collapseLabel}
          aria-pressed={collapsed}
          data-testid="sidebar-collapse"
          onClick={toggleCollapsed}
        >
          {collapsed ? (
            <PanelLeftOpenIcon className="size-[18px]" />
          ) : (
            <PanelLeftCloseIcon className="size-[18px]" />
          )}
        </Button>
      </Tooltip>

      <div className="min-w-0 flex-1">
        <Breadcrumbs className="hidden sm:block" />
        <p
          className="truncate text-[15px] font-semibold leading-tight tracking-tight sm:mt-0.5"
          data-testid="topbar-title"
        >
          {title}
        </p>
      </div>

      <div className="flex items-center gap-0.5 sm:gap-1">
        <GlobalSearch />
        <NotificationButton />
        <LanguageSwitcher />
        <ThemeSwitcher />
        <div className="ml-1.5">
          <ProfileMenu />
        </div>
      </div>
    </header>
  );
}
