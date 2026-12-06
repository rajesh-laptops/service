"use client";

import { MenuIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useShell } from "@/components/layouts/shell-context";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

/**
 * App-style bottom tab bar on phones (below lg): the portal's first four screens plus "Menu",
 * which opens the full drawer. Thumb-reachable, safe-area aware, hidden on desktop.
 */
export function MobileTabBar() {
  const t = useTranslation();
  const pathname = usePathname() ?? "";
  const { navigation, setMobileOpen } = useShell();
  const items = navigation.flatMap((g) => g.items).slice(0, 4);
  if (items.length === 0) return null;
  const activeHref = items
    .map((i) => i.href)
    .filter((h) => pathname === h || pathname.startsWith(`${h}/`))
    .sort((a, b) => b.length - a.length)[0];
  return (
    <nav
      aria-label={t("nav.mainNavigation")}
      data-testid="mobile-tab-bar"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.href === activeHref;
          return (
            <li key={item.id}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "press-effect flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-200", active && "bg-primary-soft")}>
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="max-w-full truncate px-1">{t(item.labelKey)}</span>
              </Link>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="press-effect flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
          >
            <span className="flex h-7 w-12 items-center justify-center rounded-full"><MenuIcon className="size-5" aria-hidden="true" /></span>
            {t("site.nav.menu")}
          </button>
        </li>
      </ul>
    </nav>
  );
}
