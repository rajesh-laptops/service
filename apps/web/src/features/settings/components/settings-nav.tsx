"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SETTINGS_SECTIONS, type SettingsSection } from "@/config/settings";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

const GROUPS: SettingsSection["group"][] = ["general", "preferences", "system"];

export function SettingsNav() {
  const t = useTranslation();
  const pathname = usePathname();
  return (
    <nav
      aria-label={t("settings.title")}
      className="scrollbar-thin -mx-4 overflow-x-auto px-4 lg:mx-0 lg:overflow-visible lg:px-0"
    >
      <div className="flex gap-6 lg:flex-col lg:gap-5">
        {GROUPS.map((group) => (
          <div key={group} className="min-w-max lg:min-w-0">
            <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
              {t(`settings.groups.${group}`)}
            </p>
            <ul className="flex gap-1 lg:flex-col">
              {SETTINGS_SECTIONS.filter((s) => s.group === group).map((s) => {
                const href = `/admin/settings/${s.slug}`;
                const active = pathname === href;
                const Icon = s.icon;
                return (
                  <li key={s.slug}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        active
                          ? "bg-card text-foreground shadow-card ring-1 ring-border"
                          : "text-muted-foreground hover:bg-accent hover:text-foreground",
                      )}
                    >
                      <Icon
                        className={cn("size-4", active ? "text-primary" : "")}
                        aria-hidden="true"
                      />
                      {t(s.labelKey)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}
