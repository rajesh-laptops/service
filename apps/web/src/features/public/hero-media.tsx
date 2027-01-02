/** Responsive static workshop image; no autoplay or intro downloads. */
export function HeroMedia({ alt }: { alt: string }) {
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
    </>
  );
}
