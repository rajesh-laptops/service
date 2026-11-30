"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { WHATSAPP_SECTIONS } from "@/config/whatsapp";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

export function WhatsAppSectionNav() {
  const t = useTranslation();
  const pathname = usePathname();
  return (
    <nav
      aria-label={t("whatsapp.title")}
      className="scrollbar-thin -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0"
    >
      <ul className="flex min-w-max gap-1 border-b border-border">
        {WHATSAPP_SECTIONS.map((s) => {
          const active = pathname === s.href;
          const Icon = s.icon;
          return (
            <li key={s.slug}>
              <Link
                href={s.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px flex items-center gap-2 border-b-2 px-3 py-2.5 text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  active
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {t(s.labelKey)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
