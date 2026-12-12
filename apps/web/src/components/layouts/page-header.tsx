import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Contextual actions (primary action last). Wrap on small screens. */
  actions?: ReactNode;
  eyebrow?: ReactNode;
  className?: string;
}

export function PageHeader({ title, description, actions, eyebrow, className }: PageHeaderProps) {
  return (
    <div
      className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}
    >
      <div className="min-w-0 space-y-1">
        {eyebrow ? (
          <div className="text-xs font-medium text-muted-foreground">{eyebrow}</div>
        ) : null}
        <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          {title}
        </h1>
        {description ? (
          // Phones show the title only: long explanations push the actual content below the fold.
          <p className="hidden max-w-2xl text-sm text-muted-foreground sm:block">{description}</p>
        ) : null}
      </div>
      {actions ? (
        // Phones: actions share one row (primary last), wrapping only when they don't fit.
        <div className="flex w-full flex-wrap gap-2 *:min-w-[8.5rem] *:flex-1 sm:w-auto sm:flex-nowrap sm:items-center sm:shrink-0 sm:justify-end sm:*:min-w-0 sm:*:flex-none">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
