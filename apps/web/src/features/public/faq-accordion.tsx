"use client";

import { ChevronDownIcon } from "lucide-react";
import { useId, useState } from "react";
import type { ServiceFaq } from "@/config/services-catalog";
import { cn } from "@/lib/utils";

export function FaqAccordion({ items }: { items: readonly ServiceFaq[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const baseId = useId();

  return (
    <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-card">
      {items.map((item, idx) => {
        const open = openIndex === idx;
        const panelId = `${baseId}-faq-${idx}`;
        return (
          <div key={item.question}>
            <button
              type="button"
              onClick={() => setOpenIndex(open ? null : idx)}
              aria-expanded={open}
              aria-controls={panelId}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-foreground transition-colors duration-150 hover:bg-muted/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6 sm:text-[15px]"
            >
              <span>{item.question}</span>
              <ChevronDownIcon
                className={cn(
                  "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
                  open && "rotate-180 text-brand-accent",
                )}
                aria-hidden="true"
              />
            </button>
            <div
              id={panelId}
              className={cn(
                "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
                open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
              )}
            >
              <div className="overflow-hidden">
                <div className="px-5 pb-5 text-sm leading-relaxed text-muted-foreground sm:px-6">
                  {item.answer}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
