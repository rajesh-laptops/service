"use client";

import { CheckIcon, MonitorIcon, MoonIcon, SunIcon, type LucideIcon } from "lucide-react";
import { useTheme } from "@/components/providers/theme-provider";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip } from "@/components/ui/tooltip";
import { useTranslation } from "@/lib/i18n/provider";
import { THEMES, type Theme } from "@/lib/theme/config";
import type { TranslationKey } from "@/lib/i18n/types";

export const THEME_META: Record<Theme, { icon: LucideIcon; labelKey: TranslationKey }> = {
  light: { icon: SunIcon, labelKey: "shell.themeLight" },
  dark: { icon: MoonIcon, labelKey: "shell.themeDark" },
  system: { icon: MonitorIcon, labelKey: "shell.themeSystem" },
};

export function ThemeSwitcher() {
  const t = useTranslation();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const TriggerIcon = resolvedTheme === "dark" ? MoonIcon : SunIcon;
  return (
    <DropdownMenu>
      <Tooltip content={t("shell.changeTheme")} side="bottom">
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("shell.changeTheme")}
            data-testid="theme-switcher"
            className="text-muted-foreground hover:text-foreground"
          >
            <TriggerIcon className="size-[18px]" />
          </Button>
        </DropdownMenuTrigger>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuLabel>{t("shell.theme")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {THEMES.map((value) => {
          const { icon: Icon, labelKey } = THEME_META[value];
          return (
            <DropdownMenuItem
              key={value}
              onSelect={() => setTheme(value)}
              data-testid={`theme-${value}`}
              role="menuitemradio"
              aria-checked={value === theme}
            >
              <Icon />
              <span className="flex-1">{t(labelKey)}</span>
              {value === theme ? <CheckIcon className="size-4 text-primary" /> : null}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
