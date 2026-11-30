"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ADMIN_NAVIGATION, isNavItemActive, type NavItem } from "@/config/navigation";
import { Tooltip } from "@/components/ui/tooltip";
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
  const link = (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? label : undefined}
      data-active={active || undefined}
      className={cn(
        "group relative flex h-9 items-center gap-3 rounded-md px-3 text-[13.5px] font-medium text-sidebar-foreground transition-colors duration-150 outline-none hover:bg-sidebar-accent hover:text-white focus-visible:ring-2 focus-visible:ring-sidebar-active",
        active && "bg-sidebar-accent text-white",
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
          "size-[18px] shrink-0",
          active ? "text-white" : "text-sidebar-muted group-hover:text-white",
        )}
        aria-hidden="true"
      />
      {collapsed ? null : <span className="flex-1 truncate">{label}</span>}
      {!collapsed && item.phase ? (
        <span className="rounded-[5px] border border-sidebar-border px-1.5 py-px text-[10px] font-medium text-sidebar-muted">
          P{item.phase}
        </span>
      ) : null}
    </Link>
  );
  return (
    <Tooltip content={label} side="right" disabled={!collapsed}>
      {link}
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
  return (
    <nav aria-label={t("nav.mainNavigation")} className="flex flex-col gap-5">
      {ADMIN_NAVIGATION.map((group) => (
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
          {collapsed ? (
            <div
              aria-hidden="true"
              className="mx-auto mb-2 h-px w-6 bg-sidebar-border first:hidden"
            />
          ) : null}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => (
              <li key={item.id}>
                <NavLink
                  item={item}
                  collapsed={collapsed}
                  active={isNavItemActive(item, pathname)}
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
