"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { INTRO_SEEN_KEY } from "./gate";

/** Logo time (from first paint). */
const LOGO_MS = 700;
const FADE_MS = 400;
/** If the video can't start by this point (slow network / data saver), skip straight to the page. */
const MAX_WAIT_MS = 2200;
/** Hard stop: the landing page is always open by ~4.5 s, whatever happens. */
const FAILSAFE_MS = 4500;

type Phase = "logo" | "video" | "leaving" | "done";

/**
 * Landing-page opening: ~0.7 s logo, then the dark 3D laptop teardown → reassembly → power-on,
 * then a fade into the page. The laptop motion is pre-rendered to a small H.264 video
 * (see scripts/intro-render), so it is hardware-decoded and smooth on every device —
 * no WebGL, no three.js download, no main-thread work. The page is fully server-rendered
 * underneath, so SEO and content are unaffected.
 */
export function LaptopIntro() {
  const { t } = useI18n();
  const [phase, setPhase] = useState<Phase>("logo");
  const videoRef = useRef<HTMLVideoElement>(null);
  const finishedRef = useRef(false);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setPhase("leaving");
    document.documentElement.classList.remove("lr-intro-lock");
    window.setTimeout(() => {
      videoRef.current?.pause();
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

    const video = videoRef.current;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    const skipVideo = reduceMotion || saveData || !video;
    // Timers count from navigation start: the logo is already painted by the server HTML.
    const now = performance.now();
    const timers: number[] = [window.setTimeout(finish, Math.max(0, FAILSAFE_MS - now))];

    let started = false;
    const startVideo = () => {
      if (started || finishedRef.current || !video) return;
      started = true;
      video.currentTime = 0;
      video
        .play()
        .then(() => setPhase("video"))
        .catch(() => finish()); // autoplay blocked (e.g. iOS Low Power Mode): go to the page
    };
    const ready = () => !!video && video.readyState >= 3; // HAVE_FUTURE_DATA

    timers.push(
      window.setTimeout(() => {
        if (skipVideo) return finish();
        if (ready()) return startVideo();
        video.addEventListener("canplay", startVideo, { once: true });
      }, Math.max(80, LOGO_MS - now)),
    );
    if (!skipVideo) {
      timers.push(window.setTimeout(() => !started && finish(), Math.max(0, MAX_WAIT_MS - now)));
      video.addEventListener("ended", finish, { once: true });
      video.addEventListener("error", finish, { once: true });
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      window.removeEventListener("keydown", onKey);
      video?.removeEventListener("canplay", startVideo);
      video?.removeEventListener("ended", finish);
      video?.removeEventListener("error", finish);
      document.documentElement.classList.remove("lr-intro-lock");
    };
  }, [finish]);

  if (phase === "done") return null;

  return (
    <div
      id="lr-intro"
      className="lr-intro"
      data-state={phase === "leaving" ? "leaving" : "playing"}
      data-phase={phase}
      role="dialog"
      aria-modal="true"
      aria-label={t("intro.label")}
      suppressHydrationWarning
    >
      <video
        ref={videoRef}
        className="lr-intro-video"
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
        disableRemotePlayback
        aria-hidden="true"
        tabIndex={-1}
      >
        <source src="/intro/laptop-mobile.mp4" type="video/mp4" media="(max-width: 767px)" />
        <source src="/intro/laptop-desktop.mp4" type="video/mp4" />
      </video>

      <div className="lr-intro-brand" data-gone={phase !== "logo"} aria-hidden={phase !== "logo"}>
        <div className="lr-intro-sweep" aria-hidden="true" />
        {/* eslint-disable-next-line @next/next/no-img-element -- local static brand asset, must paint instantly */}
        <img src="/brand/logo-intro.webp" width={720} height={480} alt="Rajesh Laptop Repairs" fetchPriority="high" decoding="sync" />
      </div>

      <button
        type="button"
        onClick={finish}
        className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-10 rounded-full border border-navy/15 bg-white/85 px-4 py-2 text-sm font-semibold text-navy shadow-sm backdrop-blur-md transition hover:bg-white focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
      >
        {t("intro.skip")}
      </button>
    </div>
  );
}
