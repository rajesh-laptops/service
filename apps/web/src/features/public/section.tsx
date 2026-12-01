import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHero({ eyebrow, title, description, children }: { eyebrow?: string; title: string; description?: string; children?: ReactNode }) {
  return (
    <section className="relative overflow-hidden border-b border-border bg-gradient-to-b from-primary-soft/60 to-background">
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[48rem] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />
      <div className="relative mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        {eyebrow ? <p className="text-sm font-semibold text-primary">{eyebrow}</p> : null}
        <h1 className="mt-2 max-w-3xl text-3xl font-semibold tracking-tight text-balance sm:text-5xl">{title}</h1>
        {description ? <p className="mt-4 max-w-2xl text-base text-muted-foreground sm:text-lg">{description}</p> : null}
        {children}
      </div>
    </section>
  );
}

export function Section({
  children,
  className,
  id,
  tinted = false,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
  tinted?: boolean;
}) {
  if (tinted) {
    return (
      <section id={id} className="border-y border-border/60 bg-muted/35">
        <div className={cn("mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24", className)}>{children}</div>
      </section>
    );
  }
  return (
    <section id={id} className={cn("mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24", className)}>
      {children}
    </section>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  center = false,
  align,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  center?: boolean;
  align?: "left" | "center";
}) {
  const isCentered = center || align === "center";
  return (
    <div className={cn("max-w-2xl", isCentered && "mx-auto text-center")}>
      {eyebrow ? <p className="text-sm font-semibold text-primary">{eyebrow}</p> : null}
      <h2 className="mt-2 text-2xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h2>
      {description ? <p className="mt-3 text-muted-foreground">{description}</p> : null}
    </div>
  );
}
