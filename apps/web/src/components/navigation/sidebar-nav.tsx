"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useShell } from "@/components/layouts/shell-context";
import { Tooltip } from "@/components/ui/tooltip";
import { findActiveNavItem, type NavItem } from "@/config/navigation";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

function NavLink({
  item,
  collapsed,
  active,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  active: boolean;
  onNavigate?: () => void;
}) {
  const t = useTranslation();
  const label = t(item.labelKey);
  const Icon = item.icon;
  return (
    <Tooltip content={label} side="right" disabled={!collapsed}>
      <Link
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        aria-label={collapsed ? label : undefined}
        className={cn(
          "group relative flex h-9 items-center gap-3 rounded-md px-3 text-[13.5px] font-medium text-sidebar-foreground transition-[color,background-color] duration-150 outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-active",
          active && "bg-sidebar-accent text-sidebar-accent-foreground shadow-xs",
          collapsed && "justify-center px-0",
        )}
      >
        {active ? (
          <span
            aria-hidden="true"
            className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r-full bg-sidebar-active"
          />
        ) : null}
        <Icon
          className={cn(
            "size-[18px] shrink-0 transition-colors duration-150",
            active ? "text-sidebar-active" : "text-sidebar-muted group-hover:text-sidebar-accent-foreground",
          )}
          aria-hidden="true"
        />
        {collapsed ? null : <span className="flex-1 truncate">{label}</span>}
      </Link>
    </Tooltip>
  );
}

export function SidebarNav({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const t = useTranslation();
  const pathname = usePathname();
  const { navigation } = useShell();
  const active = findActiveNavItem(navigation, pathname);
  return (
    <nav aria-label={t("nav.mainNavigation")} className="flex flex-col gap-5">
      {navigation.map((group) => (
        <div key={group.key} role="group" aria-labelledby={`nav-group-${group.key}`}>
          <p
            id={`nav-group-${group.key}`}
            className={cn(
              "mb-1.5 px-3 text-[11px] font-semibold tracking-[0.08em] text-sidebar-muted uppercase",
              collapsed && "sr-only",
            )}
          >
            {t(group.labelKey)}
          </p>
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => (
              <li key={item.id}>
                <NavLink
                  item={item}
                  collapsed={collapsed}
                  active={active?.id === item.id}
                  onNavigate={onNavigate}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
