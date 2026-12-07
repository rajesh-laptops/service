"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";

import { INTRO_SEEN_KEY } from "./gate";

const BRAND_MS = 1000;
const FADE_MS = 500;
/** Hard stop: the landing page always opens by ~6 s (5.6 s + fade), even on slow devices. */
const FAILSAFE_MS = 5600;
/** If the device can't get the 3D ready by this point, skip it and open the page. */
const MAX_LOGO_MS = 3200;

type Phase = "brand" | "laptop" | "leaving" | "done";

function shouldPlay(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (sessionStorage.getItem(INTRO_SEEN_KEY) === "1") return false;
  } catch {
    /* storage blocked */
  }
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
/** Kick off the 3D download the moment this module loads, well before React hydrates. */
const earlyScene = shouldPlay() ? import("./scene") : null;
type Controller = { dispose: () => void; play: () => void; fitTo: (seconds: number) => void };

/**
 * Landing-page opening: logo reveal, then the dark 3D laptop teardown,
 * reassembly and power-on, then a fade into the page underneath.
 * The page itself is fully server-rendered behind the overlay, so SEO and
 * content are unaffected; three.js/gsap load only when the intro actually plays.
 */
export function LaptopIntro() {
  const { t } = useI18n();
  const [phase, setPhase] = useState<Phase>("brand");
  const barRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<Controller | null>(null);
  const finishedRef = useRef(false);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setPhase("leaving");
    document.documentElement.classList.remove("lr-intro-lock");
    window.setTimeout(() => {
      controllerRef.current?.dispose();
      controllerRef.current = null;
      setPhase("done");
    }, FADE_MS);
  }, []);

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(INTRO_SEEN_KEY) === "1";
      sessionStorage.setItem(INTRO_SEEN_KEY, "1");
    } catch {
      /* storage blocked: just play it */
    }
    if (seen) {
      finishedRef.current = true;
      document.documentElement.classList.remove("lr-intro-lock");
      const t0 = window.setTimeout(() => setPhase("done"), 0);
      return () => window.clearTimeout(t0);
    }
    document.documentElement.classList.add("lr-intro-lock");

    let cancelled = false;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Timers count from navigation start (the logo is painted by the server HTML),
    // so slow hydration never stretches the total past ~7 s.
    const elapsed = performance.now();
    const failsafe = window.setTimeout(finish, Math.max(0, FAILSAFE_MS - elapsed));
    // Load and build the 3D scene *behind* the logo (timeline paused), so the heavy
    // one-off work (parsing three.js, textures, shader compile) overlaps the logo's 1 s.
    let sceneReady = false;
    let logoDone = false;
    const playWhenBothReady = () => {
      if (cancelled || finishedRef.current || !sceneReady || !logoDone) return;
      setPhase("laptop");
      const left = (FAILSAFE_MS - performance.now()) / 1000 - 0.15;
      controllerRef.current?.fitTo(Math.max(2.4, Math.min(3.6, left)));
      controllerRef.current?.play();
    };
    if (!reduceMotion) {
      (earlyScene ?? import("./scene"))
        .then((scene) => {
          if (cancelled || finishedRef.current) return;
          if (!scene.supportsWebGL() || !stageRef.current || !labelsRef.current) return finish();
          controllerRef.current = scene.startLaptopIntro(stageRef.current, labelsRef.current, {
            startPaused: true,
            onProgress: (p: number) => {
              if (barRef.current) barRef.current.style.transform = `scaleX(${p})`;
            },
            onReveal: () => finish(),
            onComplete: () => finish(),
          });
          sceneReady = true;
          playWhenBothReady();
        })
        .catch(() => finish());
    }

    // Logo shows for 1 s, then hands straight to the laptop (never an empty stage):
    // if 3D is still warming up, the logo simply stays until it is ready.
    const brandTimer = window.setTimeout(() => {
      if (reduceMotion) return finish();
      logoDone = true;
      playWhenBothReady();
    }, Math.max(150, (reduceMotion ? 900 : BRAND_MS) - elapsed));
    // Slow device: don't hold the visitor on the logo, go straight to the page.
    const slowTimer = window.setTimeout(() => {
      if (!sceneReady) finish();
    }, Math.max(0, MAX_LOGO_MS - elapsed));

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);

    return () => {
      cancelled = true;
      window.clearTimeout(failsafe);
      window.clearTimeout(brandTimer);
      window.clearTimeout(slowTimer);
      window.removeEventListener("keydown", onKey);
      controllerRef.current?.dispose();
      controllerRef.current = null;
      document.documentElement.classList.remove("lr-intro-lock");
    };
  }, [finish]);

  if (phase === "done") return null;

  return (
    <div
      id="lr-intro"
      className="lr-intro"
      data-state={phase === "leaving" ? "leaving" : "playing"}
      role="dialog"
      aria-modal="true"
      aria-label={t("intro.label")}
      suppressHydrationWarning
    >
      <div ref={stageRef} className="lr-intro-stage" aria-hidden="true" />
      <div ref={labelsRef} className="lr-intro-labels" aria-hidden="true" />

      <div className="lr-intro-brand" data-gone={phase !== "brand"} aria-hidden={phase !== "brand"}>
        <div className="lr-intro-sweep" aria-hidden="true" />
        {/* eslint-disable-next-line @next/next/no-img-element -- local static brand asset, must paint instantly */}
        <img
          src="/brand/logo.webp"
          width={960}
          height={640}
          alt="Rajesh Laptop Repairs"
          fetchPriority="high"
          decoding="async"
        />
      </div>

      <button
        type="button"
        onClick={finish}
        className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-10 rounded-full border border-navy/15 bg-white/85 px-4 py-2 text-sm font-semibold text-navy shadow-sm backdrop-blur-md transition hover:bg-white focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
      >
        {t("intro.skip")}
      </button>

      <div ref={barRef} className="lr-intro-bar" data-on={phase === "laptop"} aria-hidden="true" />
    </div>
  );
}
