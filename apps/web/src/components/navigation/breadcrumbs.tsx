"use client";

import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { buildBreadcrumbs } from "@/config/breadcrumbs";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

export function Breadcrumbs({ className }: { className?: string }) {
  const t = useTranslation();
  const pathname = usePathname();
  const crumbs = buildBreadcrumbs(pathname);
  return (
    <nav aria-label={t("shell.breadcrumb")} className={cn("min-w-0", className)}>
      <ol className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;
          const label = crumb.text ?? t(crumb.labelKey);
          return (
            <li key={`${crumb.href}-${index}`} className="flex min-w-0 items-center gap-1">
              {index > 0 ? (
                <ChevronRightIcon className="size-3 shrink-0 opacity-60" aria-hidden="true" />
              ) : null}
              {last || !crumb.href ? (
                <span
                  aria-current={last ? "page" : undefined}
                  className="truncate font-medium text-foreground/80"
                >
                  {label}
                </span>
              ) : (
                <Link
                  href={crumb.href}
                  className="truncate rounded-sm transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function usePageTitle(): string {
  const t = useTranslation();
  const pathname = usePathname();
  const crumbs = buildBreadcrumbs(pathname);
  const last = crumbs[crumbs.length - 1];
  return last ? (last.text ?? t(last.labelKey)) : t("app.name");
}
