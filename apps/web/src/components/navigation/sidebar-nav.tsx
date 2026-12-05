"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useShell } from "@/components/layouts/shell-context";
import { Tooltip } from "@/components/ui/tooltip";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";
import { findActiveNavItem, flattenItems, type NavItem } from "@/config/navigation";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

function NavLink({
  item,
  collapsed,
  active,
  onNavigate,
  nested = false,
}: {
  item: NavItem;
  collapsed: boolean;
  active: boolean;
  onNavigate?: () => void;
  nested?: boolean;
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
          "group relative flex items-center gap-3 rounded-lg px-3 font-medium text-sidebar-foreground transition-[color,background-color] duration-200 outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-active",
          nested ? "h-8 text-[13px]" : "h-10 text-[14px]",
          active && "bg-sidebar-accent font-semibold text-sidebar-active",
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
            nested ? "size-4 shrink-0 transition-colors duration-150" : "size-[18px] shrink-0 transition-colors duration-150",
            active ? "text-sidebar-active" : "text-sidebar-muted group-hover:text-sidebar-accent-foreground",
          )}
          aria-hidden="true"
        />
        {collapsed ? null : <span className="flex-1 truncate">{label}</span>}
      </Link>
    </Tooltip>
  );
}

/** A main item; its related screens show nested underneath while you are in that area (or when opened). */
function NavEntry({ item, collapsed, active, onNavigate }: { item: NavItem; collapsed: boolean; active: NavItem | undefined; onNavigate?: () => void }) {
  const t = useTranslation();
  const children = item.children ?? [];
  const inArea = !!active && flattenItems([item]).some((x) => x === active || (x.id === active.id && x.href === active.href));
  const [manual, setManual] = useState<boolean | null>(null);
  const open = !collapsed && children.length > 0 && (manual ?? inArea);
  const isActive = (x: NavItem) => !!active && x.id === active.id && x.href === active.href;
  return (
    <li>
      <div className="relative">
        <NavLink item={item} collapsed={collapsed} active={isActive(item)} onNavigate={onNavigate} />
        {!collapsed && children.length ? (
          <button
            type="button"
            onClick={() => setManual(!open)}
            aria-expanded={open}
            aria-label={`${t(item.labelKey)}: ${open ? t("common.collapse") : t("common.expand")}`}
            className="absolute top-1/2 right-1 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-sidebar-muted transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-active focus-visible:outline-none"
          >
            <ChevronDownIcon className={cn("size-4 transition-transform duration-200", open && "rotate-180")} />
          </button>
        ) : null}
      </div>
      {open ? (
        <ul className="animate-tab-enter mt-0.5 ml-[1.35rem] flex flex-col gap-0.5 border-l border-sidebar-border pl-2">
          {children.map((c) => (
            <li key={`${c.id}:${c.href}`}>
              <NavLink item={c} collapsed={false} active={isActive(c)} onNavigate={onNavigate} nested />
            </li>
          ))}
        </ul>
      ) : null}
    </li>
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
              <NavEntry key={item.id} item={item} collapsed={collapsed} active={active} onNavigate={onNavigate} />
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
