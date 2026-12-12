"use client";

import { MenuIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useShell } from "@/components/layouts/shell-context";
import { flattenNav } from "@/config/navigation";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

/**
 * The four everyday screens per portal, in order, with short labels that fit a phone tab.
 * Only screens the person may open appear (taken from their permitted navigation); missing ones are
 * filled from the rest of the menu.
 */
const TABS: Record<string, { href: string; label: string }[]> = {
  admin: [
    { href: "/admin/dashboard", label: "tabs.home" },
    { href: "/admin/services", label: "tabs.repairs" },
    { href: "/admin/invoices", label: "tabs.invoices" },
    { href: "/admin/attendance", label: "tabs.attendance" },
  ],
  staff: [
    { href: "/staff/dashboard", label: "tabs.home" },
    { href: "/staff/all-repairs", label: "tabs.repairs" },
    { href: "/staff/attendance", label: "tabs.attendance" },
    { href: "/staff/invoices", label: "tabs.invoices" },
  ],
  dealer: [
    { href: "/dealer/dashboard", label: "tabs.home" },
    { href: "/dealer/laptops", label: "tabs.laptops" },
    { href: "/dealer/enquiries", label: "tabs.enquiries" },
    { href: "/dealer/submissions", label: "tabs.repairs" },
  ],
};

/**
 * App-style bottom tab bar on phones (below lg): four everyday screens plus "Menu", which opens
 * the full drawer. Thumb-reachable, safe-area aware, hidden on desktop.
 */
export function MobileTabBar() {
  const t = useTranslation();
  const pathname = usePathname() ?? "";
  const { portal, navigation, setMobileOpen } = useShell();
  const top = navigation.flatMap((g) => g.items);
  const all = flattenNav(navigation);
  const preferred = (TABS[portal] ?? [])
    .map((tab) => {
      const item = all.find((i) => i.href === tab.href);
      return item ? { ...item, labelKey: tab.label as typeof item.labelKey } : null;
    })
    .filter((i): i is NonNullable<typeof i> => i !== null);
  const items = [...preferred, ...top.filter((i) => !preferred.some((p) => p.href === i.href))].slice(0, 4);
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
