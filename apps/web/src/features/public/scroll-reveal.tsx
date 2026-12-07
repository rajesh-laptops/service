"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Lightweight scroll reveal for public pages: elements with `data-reveal` fade and rise into place
 * the first time they enter the screen. Content is visible without JavaScript (the hidden state is
 * only applied once this runs), and nothing animates for people who prefer reduced motion.
 */
export function ScrollReveal() {
  const pathname = usePathname();
  useEffect(() => {
    if (typeof window === "undefined" || !("IntersectionObserver" in window)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;
    root.classList.add("reveal-ready");
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("is-revealed");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    const els = document.querySelectorAll<HTMLElement>("[data-reveal]:not(.is-revealed)");
    els.forEach((el) => {
      // Anything already on screen shows immediately (no flash on first paint).
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.92) el.classList.add("is-revealed");
      else io.observe(el);
    });
    return () => io.disconnect();
  }, [pathname]);
  return null;
}
