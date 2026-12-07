"use client";

import { PROBLEM_GROUPS, problemLabel } from "@lsc/constants";
import { CheckIcon, SearchIcon, XIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

const MAX = 12;

/**
 * Searchable, grouped multi-select of laptop problems. Selected problems show as removable chips;
 * the free-text field next to it stays available for anything not in the list.
 */
export function ProblemPicker({ id, value, onChange }: { id?: string; value: string[]; onChange: (v: string[]) => void }) {
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const selected = useMemo(() => new Set(value), [value]);
  const groups = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return PROBLEM_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((i) => words.every((w) => `${i.label} ${g.label}`.toLowerCase().includes(w))),
    })).filter((g) => g.items.length);
  }, [q]);
  const toggle = (key: string) => {
    if (selected.has(key)) onChange(value.filter((k) => k !== key));
    else if (value.length < MAX) onChange([...value, key]);
  };

  return (
    <div className="space-y-2 rounded-xl border border-input bg-background p-2.5" data-testid="problem-picker">
      {value.length ? (
        <div className="flex flex-wrap gap-1.5" aria-label={t("problems.selected")}>
          {value.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => toggle(k)}
              className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
              aria-label={`${t("common.remove")} ${problemLabel(k)}`}
            >
              {problemLabel(k)} <XIcon className="size-3" />
            </button>
          ))}
        </div>
      ) : null}
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("problems.search")} className="h-9 pl-8" autoComplete="off" />
      </div>
      <div className="max-h-64 space-y-2.5 overflow-y-auto overscroll-contain pr-1">
        {groups.length ? (
          groups.map((g) => (
            <div key={g.key}>
              <p className="mb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{g.label}</p>
              <div className="flex flex-wrap gap-1.5">
                {g.items.map((i) => {
                  const on = selected.has(i.key);
                  return (
                    <button
                      key={i.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(i.key)}
                      data-testid={`problem-${i.key}`}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors",
                        on ? "border-primary bg-primary-soft font-medium text-primary" : "border-border hover:border-primary/60 hover:bg-muted",
                      )}
                    >
                      {on ? <CheckIcon className="size-3" /> : null}
                      {i.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        ) : (
          <p className="px-1 py-2 text-xs text-muted-foreground">{t("problems.noMatch")}</p>
        )}
      </div>
    </div>
  );
}
