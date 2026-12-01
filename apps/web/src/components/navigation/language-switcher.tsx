"use client";

import { CheckIcon, LanguagesIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LOCALE_NATIVE_NAMES, SUPPORTED_LOCALES } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/provider";

const LOCALE_SHORT: Record<string, string> = {
  en: "EN",
  te: "తెలుగు",
  hi: "हिन्दी",
};

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          title={t("shell.changeLanguage")}
          aria-label={t("shell.changeLanguage")}
          data-testid="language-switcher"
          className="h-8 gap-1.5 px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <LanguagesIcon className="size-4 shrink-0" />
          <span>{LOCALE_SHORT[locale] ?? locale.toUpperCase()}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>{t("shell.language")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {SUPPORTED_LOCALES.map((code) => (
          <DropdownMenuItem
            key={code}
            lang={code}
            onSelect={() => setLocale(code)}
            data-testid={`locale-${code}`}
            aria-checked={code === locale}
            role="menuitemradio"
          >
            <span className="flex-1">{LOCALE_NATIVE_NAMES[code]}</span>
            {code !== "en" ? (
              <span className="text-xs text-muted-foreground">{t(`locales.${code}`)}</span>
            ) : null}
            {code === locale ? (
              <CheckIcon className="size-4 text-primary" />
            ) : (
              <span className="size-4" />
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
