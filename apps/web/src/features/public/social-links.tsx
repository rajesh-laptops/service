import { BRAND_ICONS } from "@lsc/constants";
import type { CSSProperties } from "react";
import type { ResolvedBusinessInfo } from "@/config/business";
import { cn } from "@/lib/utils";

/**
 * Clickable social icons for the business (landing page + footer). Only platforms configured in
 * Admin → Settings → Business profile are shown.
 */
export function SocialLinks({ links, size = "md", className, tone = "default" }: { links: ResolvedBusinessInfo["socialLinks"]; size?: "sm" | "md" | "lg"; className?: string; tone?: "default" | "onDark" }) {
  if (!links.length) return null;
  const box = size === "lg" ? "size-12" : size === "sm" ? "size-9" : "size-10";
  const icon = size === "lg" ? "size-5" : size === "sm" ? "size-4" : "size-[18px]";
  return (
    <ul className={cn("flex flex-wrap gap-2", className)} aria-label="Social media" data-testid="social-links">
      {links.map((l) => {
        const b = BRAND_ICONS[l.key];
        return (
          <li key={l.key}>
            <a
              href={l.url}
              target="_blank"
              rel="noreferrer noopener"
              aria-label={`${b.label} (opens in a new tab)`}
              title={b.label}
              className={cn(
                "flex items-center justify-center rounded-full border transition-[transform,background-color,color,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-transparent hover:bg-[var(--brand)] hover:text-white hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:hover:translate-y-0",
                tone === "onDark" ? "border-white/20 text-white/85" : "border-border bg-card text-foreground",
                box,
              )}
              style={{ "--brand": b.color } as CSSProperties}
              data-testid={`social-${l.key}`}
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={icon}>
                <path d={b.path} />
              </svg>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
