"use client";

import { LaptopIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface RefurbishedShowcaseImageProps {
  src: string;
  alt: string;
  className?: string;
}

/**
 * Dedicated fade-in showcase image for the Refurbished Laptops page.
 * - Reserves aspect-[4/3] geometry to prevent layout shifts (CLS = 0).
 * - Starts at opacity-0 and smoothly fades to opacity-100 over 700ms once loaded.
 * - Displays a subtle loading placeholder until ready and a graceful fallback on error.
 * - Respects prefers-reduced-motion and prevents flicker on re-renders or cached loads.
 */
export function RefurbishedShowcaseImage({ src, alt, className }: RefurbishedShowcaseImageProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");

  useEffect(() => {
    const el = imgRef.current;
    if (!el || status !== "loading") return;
    if (el.complete) {
      if (el.naturalWidth > 0) {
        // Trigger smooth fade-in on next animation frame for cached images too (instant under reduced-motion).
        const raf = window.requestAnimationFrame(() => setStatus("loaded"));
        return () => window.cancelAnimationFrame(raf);
      }
      setStatus("error");
    }
  }, [src, status]);

  return (
    <div
      className={cn(
        "relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-border bg-muted",
        className,
      )}
      data-testid="refurbished-showcase-image"
      data-image-state={status}
    >
      {/* Loading placeholder */}
      {status === "loading" ? (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-muted via-muted/80 to-muted/50 motion-safe:animate-pulse"
        >
          <LaptopIcon className="size-8 text-muted-foreground/40" />
          <span className="text-xs font-medium text-muted-foreground/70">Loading preview…</span>
        </div>
      ) : null}

      {/* Fallback on image load failure */}
      {status === "error" ? (
        <div
          role="img"
          aria-label={alt}
          className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-gradient-to-br from-slate-100 to-slate-200/80 px-6 text-center dark:from-slate-900 dark:to-slate-800/90"
        >
          <span className="flex size-12 items-center justify-center rounded-xl border border-border bg-background/80 text-primary shadow-xs">
            <LaptopIcon className="size-6" aria-hidden="true" />
          </span>
          <p className="text-sm font-medium text-foreground">Quality-Checked Refurbished Laptops</p>
          <p className="max-w-xs text-xs text-muted-foreground">{alt}</p>
        </div>
      ) : (
        /* eslint-disable-next-line @next/next/no-img-element -- dedicated smooth opacity fade-in with naturalWidth check */
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          width={1200}
          height={900}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("error")}
          className={cn(
            "absolute inset-0 size-full object-cover transition-opacity duration-700 ease-out motion-reduce:transition-none motion-reduce:opacity-100",
            status === "loaded" ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </div>
  );
}
