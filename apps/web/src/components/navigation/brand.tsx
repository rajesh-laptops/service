"use client";

import Link from "next/link";
import { BrandMark, BrandWordmark } from "@/components/brand/brand-mark";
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
      <BrandMark size={36} />
      <span className={cn("min-w-0", collapsed && "sr-only")}>
        <BrandWordmark className="block text-sm" />
        <span className="block truncate text-xs text-sidebar-muted">{t("app.tagline")}</span>
      </span>
    </Link>
  );
}
