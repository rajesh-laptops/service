"use client";

import { LaptopIcon } from "lucide-react";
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
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-accent text-brand-accent-foreground shadow-sm transition-transform duration-150 group-hover:scale-[1.03]">
        <LaptopIcon className="size-[18px]" aria-hidden="true" />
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
