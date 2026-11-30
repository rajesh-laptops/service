"use client";

import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useShell } from "@/components/layouts/shell-context";
import { findActiveNavItem, flattenNav } from "@/config/navigation";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

function useCrumbs() {
  const t = useTranslation();
  const pathname = usePathname();
  const { navigation, portal } = useShell();
  const home = flattenNav(navigation)[0];
  const active = findActiveNavItem(navigation, pathname);
  const crumbs: { label: string; href?: string }[] = [{ label: t(`portals.${portal}`), href: home?.href }];
  if (active && active.id !== home?.id) crumbs.push({ label: t(active.labelKey), href: active.href });
  if (active && pathname !== active.href) crumbs.push({ label: t("common.details") });
  if (active?.id === home?.id && pathname === home?.href) crumbs.push({ label: t(home.labelKey) });
  return crumbs;
}

export function Breadcrumbs({ className }: { className?: string }) {
  const t = useTranslation();
  const crumbs = useCrumbs();
  return (
    <nav aria-label={t("shell.breadcrumb")} className={cn("min-w-0", className)}>
      <ol className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={`${c.label}-${i}`} className="flex min-w-0 items-center gap-1">
              {i > 0 ? <ChevronRightIcon className="size-3 shrink-0 opacity-60" aria-hidden="true" /> : null}
              {last || !c.href ? (
                <span aria-current={last ? "page" : undefined} className="truncate font-medium text-foreground/80">{c.label}</span>
              ) : (
                <Link href={c.href} className="truncate rounded-sm transition-colors hover:text-foreground">{c.label}</Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function usePageTitle(): string {
  const crumbs = useCrumbs();
  return crumbs.filter((c) => c.href || crumbs.length === 1).at(-1)?.label ?? crumbs.at(-1)?.label ?? "";
}
