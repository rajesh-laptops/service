"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Landing-page hero: the workshop photo appears at once (fast first paint), then a short looping
 * video of the same scene (slow camera move) fades in over it. The video is muted, never blocks the
 * page, pauses when scrolled out of view, and is skipped for people who turn off motion.
 */
export function HeroMedia({ alt }: { alt: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const v = videoRef.current;
    // play() returns a promise in modern browsers and nothing in older ones; never let it throw.
    const play = () => {
      try {
        void Promise.resolve(v?.play()).catch(() => undefined);
      } catch {
        /* autoplay blocked: the photo stays */
      }
    };
    if (!v) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      v.removeAttribute("autoplay");
      v.pause();
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      play();
      return;
    }
    const io = new IntersectionObserver((entries) => {
      const visible = entries.some((e) => e.isIntersecting);
      if (visible) play();
      else v.pause();
    });
    io.observe(v);
    return () => io.disconnect();
  }, []);

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- local static asset, first paint */}
      <img
        src="/images/hero-technician.webp"
        srcSet="/images/hero-technician-800.webp 800w, /images/hero-technician.webp 1600w"
        sizes="(min-width: 1024px) 560px, 100vw"
        alt={alt}
        fetchPriority="high"
        decoding="async"
        width={1600}
        height={1200}
        className="block size-full object-cover"
      />
      <video
        ref={videoRef}
        className={`absolute inset-0 block size-full object-cover transition-opacity duration-700 motion-reduce:hidden ${playing ? "opacity-100" : "opacity-0"}`}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        poster="/images/hero-technician-800.webp"
        aria-hidden="true"
        tabIndex={-1}
        onPlaying={() => setPlaying(true)}
        data-testid="hero-video"
      >
        <source src="/intro/hero-technician-mobile.mp4" type="video/mp4" media="(max-width: 767px)" />
        <source src="/intro/hero-technician.mp4" type="video/mp4" />
      </video>
    </>
  );
}
