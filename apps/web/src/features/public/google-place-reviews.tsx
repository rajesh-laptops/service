"use client";

import { useEffect, useRef, useState } from "react";

/*
 * Live Google reviews with Google's own Places UI Kit widget (Place Details element).
 * - No Google sign-in: only a browser API key (restrict it to laptoprefix.in in Google Cloud) and
 *   the shop's Place ID.
 * - Nothing is stored: Google draws the rating and reviews with the attribution its terms require
 *   (author, link to the review on Google Maps, Google logo).
 * - Loads only when the section scrolls into view, so it never slows the first page load.
 * Configure NEXT_PUBLIC_GOOGLE_MAPS_API_KEY and NEXT_PUBLIC_GOOGLE_PLACE_ID; without them nothing renders.
 */

const API_KEY = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "").trim();
const PLACE_ID = (process.env.NEXT_PUBLIC_GOOGLE_PLACE_ID ?? "").trim();
const VALID_PLACE_ID = /^[A-Za-z0-9_-]{10,200}$/.test(PLACE_ID);
const VALID_KEY = /^[A-Za-z0-9_-]{20,100}$/.test(API_KEY);

export const googlePlaceReviewsConfigured = VALID_KEY && VALID_PLACE_ID;

let loader: Promise<void> | null = null;

function loadMaps(): Promise<void> {
  if (loader) return loader;
  loader = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    const params = new URLSearchParams({ key: API_KEY, v: "weekly", libraries: "places", loading: "async", callback: "__lscMapsReady" });
    (window as unknown as Record<string, unknown>).__lscMapsReady = () => resolve();
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.async = true;
    script.onerror = () => {
      loader = null;
      reject(new Error("Google Maps could not load"));
    };
    document.head.appendChild(script);
  }).then(() => customElements.whenDefined("gmp-place-details").then(() => undefined));
  return loader;
}

export function GooglePlaceReviews({ className }: { className?: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");

  useEffect(() => {
    if (!googlePlaceReviewsConfigured) return;
    const box = wrapRef.current;
    if (!box) return;
    let cancelled = false;
    const start = () => {
      setState("loading");
      loadMaps()
        .then(() => {
          if (cancelled || !boxRef.current) return;
          // PLACE_ID is validated above (letters, digits, - and _ only), so this markup is safe.
          boxRef.current.innerHTML = `
            <gmp-place-details style="width:100%">
              <gmp-place-details-place-request place="${PLACE_ID}"></gmp-place-details-place-request>
              <gmp-place-content-config>
                <gmp-place-rating></gmp-place-rating>
                <gmp-place-reviews></gmp-place-reviews>
                <gmp-place-attribution></gmp-place-attribution>
              </gmp-place-content-config>
            </gmp-place-details>`;
          setState("ready");
        })
        .catch(() => !cancelled && setState("error"));
    };
    if (!("IntersectionObserver" in window)) {
      start();
      return () => {
        cancelled = true;
      };
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          start();
        }
      },
      { rootMargin: "300px" },
    );
    io.observe(box);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, []);

  if (!googlePlaceReviewsConfigured) return null;
  return (
    <div ref={wrapRef} className={className} data-testid="google-place-reviews">
      {state === "loading" || state === "idle" ? <div className="skeleton-shimmer h-64 rounded-2xl border border-border bg-muted/60" aria-hidden="true" /> : null}
      {state === "error" ? <p className="rounded-xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">Google reviews could not load right now.</p> : null}
      <div ref={boxRef} className="overflow-hidden rounded-2xl border border-border bg-card" style={state === "ready" ? undefined : { height: 0, border: 0 }} />
    </div>
  );
}
