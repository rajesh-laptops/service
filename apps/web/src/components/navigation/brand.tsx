"use client";

import Link from "next/link";
import { useShell } from "@/components/layouts/shell-context";
import { flattenNav } from "@/config/navigation";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

export function Brand({ collapsed = false }: { collapsed?: boolean }) {
  const t = useTranslation();
  const { navigation } = useShell();
  return (
    <Link
      href={flattenNav(navigation)[0]?.href ?? "/"}
      className="group flex min-w-0 items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-sidebar-active"
    >
      <span className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[11px] bg-[linear-gradient(135deg,#0A84FF_0%,#0875E1_55%,#102447_100%)] text-white shadow-sm ring-1 ring-white/15 transition-transform duration-200 group-hover:scale-[1.04]">
        <svg viewBox="0 0 36 36" fill="none" className="size-6" aria-hidden="true">
          <rect x="6.5" y="8" width="23" height="15" rx="2.2" stroke="currentColor" strokeWidth="1.9" />
          <rect x="14.5" y="12" width="7" height="7" rx="1.3" fill="#F59E0B" stroke="#ffffff" strokeWidth="1.1" />
          <path
            d="M16.5 10.2V12M19.5 10.2V12M16.5 19V20.8M19.5 19V20.8M12.7 14H14.5M12.7 17H14.5M21.5 14H23.3M21.5 17H23.3"
            stroke="#93C5FD"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <path d="M4 25.5H32L30.2 28H5.8L4 25.5Z" fill="currentColor" />
        </svg>
      </span>
      <span className={cn("min-w-0", collapsed && "sr-only")}>
        <span className="block truncate text-sm font-semibold tracking-tight text-sidebar-accent-foreground">
          {t("app.name")}
        </span>
        <span className="block truncate text-xs text-sidebar-muted">{t("app.tagline")}</span>
      </span>
    </Link>
  );
}
