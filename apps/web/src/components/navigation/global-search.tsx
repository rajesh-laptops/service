"use client";

import { CornerDownLeftIcon, SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, type KeyboardEvent } from "react";
import { useShell } from "@/components/layouts/shell-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ALL_NAV_ITEMS, ADMIN_NAVIGATION } from "@/config/navigation";
import { SETTINGS_SECTIONS } from "@/config/settings";
import { WHATSAPP_SECTIONS } from "@/config/whatsapp";
import { useTranslation } from "@/lib/i18n/provider";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface SearchEntry {
  id: string;
  label: string;
  context: string;
  href: string;
  icon: LucideIcon;
}

export function useSearchEntries(): SearchEntry[] {
  const t = useTranslation();
  return useMemo(() => {
    const groupOf = (id: string) => ADMIN_NAVIGATION.find((g) => g.items.some((i) => i.id === id));
    const nav: SearchEntry[] = ALL_NAV_ITEMS.map((item) => ({
      id: `nav-${item.id}`,
      label: t(item.labelKey),
      context: t(groupOf(item.id)!.labelKey),
      href: item.href,
      icon: item.icon,
    }));
    const wa: SearchEntry[] = WHATSAPP_SECTIONS.filter(
      (s) => !["overview", "inbox", "templates", "automation"].includes(s.slug),
    ).map((s) => ({
      id: `wa-${s.slug}`,
      label: t(s.labelKey),
      context: t("nav.items.whatsapp"),
      href: s.href,
      icon: s.icon,
    }));
    const settings: SearchEntry[] = SETTINGS_SECTIONS.map((s) => ({
      id: `settings-${s.slug}`,
      label: t(s.labelKey),
      context: t("nav.items.settings"),
      href: `/admin/settings/${s.slug}`,
      icon: s.icon,
    }));
    return [...nav, ...wa, ...settings];
  }, [t]);
}

export function filterSearchEntries(entries: SearchEntry[], query: string): SearchEntry[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return entries.slice(0, 8);
  return entries.filter((e) => `${e.label} ${e.context}`.toLocaleLowerCase().includes(q));
}

/** Topbar trigger + command-palette dialog (Ctrl/⌘ + K). Searches pages and settings now; records later. */
export function GlobalSearch() {
  const t = useTranslation();
  const { searchOpen, setSearchOpen } = useShell();

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setSearchOpen]);

  return (
    <>
      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        data-testid="global-search-trigger"
        aria-label={t("shell.searchLabel")}
        className="hidden h-9 w-64 items-center gap-2 rounded-md border border-input bg-card px-3 text-sm text-muted-foreground shadow-xs transition-colors hover:border-ring/40 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/20 focus-visible:outline-none md:flex xl:w-72"
      >
        <SearchIcon className="size-4" aria-hidden="true" />
        <span className="flex-1 text-left">{t("shell.searchPlaceholder")}</span>
        <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-[10px] font-medium">
          {t("shell.searchShortcut")}
        </kbd>
      </button>
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground md:hidden"
        aria-label={t("shell.searchLabel")}
        onClick={() => setSearchOpen(true)}
      >
        <SearchIcon className="size-[18px]" />
      </Button>
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        {searchOpen ? <SearchDialogBody onDone={() => setSearchOpen(false)} /> : null}
      </Dialog>
    </>
  );
}

function SearchDialogBody({ onDone }: { onDone: () => void }) {
  const t = useTranslation();
  const router = useRouter();
  const entries = useSearchEntries();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const results = filterSearchEntries(entries, query);
  const activeIndex = Math.min(active, Math.max(results.length - 1, 0));

  const go = (entry: SearchEntry | undefined) => {
    if (!entry) return;
    router.push(entry.href);
    onDone();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % Math.max(results.length, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i - 1 + results.length) % Math.max(results.length, 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(results[activeIndex]);
    }
  };

  return (
    <DialogContent
      className="top-[15%] max-w-xl translate-y-0 gap-0 p-0"
      closeLabel={t("common.close")}
    >
      <DialogTitle className="sr-only">{t("shell.searchLabel")}</DialogTitle>
      <DialogDescription className="sr-only">{t("shell.searchRecordsNote")}</DialogDescription>
      <div className="flex items-center gap-2 border-b border-border px-4">
        <SearchIcon className="size-4 text-muted-foreground" aria-hidden="true" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={
            results[activeIndex] ? `${listId}-${results[activeIndex].id}` : undefined
          }
          aria-label={t("shell.searchLabel")}
          data-testid="global-search-input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder={t("shell.searchPlaceholder")}
          className="h-12 flex-1 bg-transparent pr-8 text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div className="max-h-80 overflow-y-auto p-2">
        <p className="px-2 pt-1 pb-2 text-xs font-medium text-muted-foreground">
          {t("shell.searchPages")}
        </p>
        {results.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            {t("shell.searchNoMatches", { query })}
          </p>
        ) : (
          <ul id={listId} role="listbox" aria-label={t("shell.searchPages")}>
            {results.map((entry, index) => {
              const Icon = entry.icon;
              return (
                <li
                  key={entry.id}
                  id={`${listId}-${entry.id}`}
                  role="option"
                  aria-selected={index === activeIndex}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => go(entry)}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm",
                    index === activeIndex && "bg-accent",
                  )}
                >
                  <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span className="flex-1 font-medium">{entry.label}</span>
                  <span className="text-xs text-muted-foreground">{entry.context}</span>
                  {index === activeIndex ? (
                    <CornerDownLeftIcon
                      className="size-3.5 text-muted-foreground"
                      aria-hidden="true"
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
        {t("shell.searchRecordsNote")}
      </p>
    </DialogContent>
  );
}
