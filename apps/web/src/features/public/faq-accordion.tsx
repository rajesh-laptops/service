"use client";

import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";
import type { ServiceFaq } from "@/config/services-catalog";
import { cn } from "@/lib/utils";

export function FaqAccordion({ items }: { items: readonly ServiceFaq[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="divide-y divide-border rounded-2xl border border-border bg-card">
      {items.map((item, idx) => {
        const open = openIndex === idx;
        return (
          <div key={item.question}>
            <button
              type="button"
              onClick={() => setOpenIndex(open ? null : idx)}
              aria-expanded={open}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-foreground transition-colors hover:bg-muted/40 sm:px-6 sm:text-[15px]"
            >
              <span>{item.question}</span>
              <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180 text-primary")} />
            </button>
            {open ? (
              <div className="px-5 pb-5 text-sm leading-relaxed text-muted-foreground sm:px-6">
                {item.answer}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
