"use client";

import {
  ArrowRightIcon,
  BadgeCheckIcon,
  CheckCircle2Icon,
  ClockIcon,
  ExternalLinkIcon,
  FacebookIcon,
  LaptopIcon,
  LayoutGridIcon,
  MapPinIcon,
  MessageCircleIcon,
  NavigationIcon,
  PhoneIcon,
  ShieldCheckIcon,
  WrenchIcon,
  YoutubeIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Money } from "@/components/app/money";
import { Button } from "@/components/ui/button";
import {
  BUSINESS_DEFAULTS,
  formatTime12h,
  getOpenStatusIST,
  prettyPhone,
  resolveBusinessInfo,
  telHref,
  waHref,
} from "@/config/business";
import { BRANDS_CATALOG } from "@/config/services-catalog";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import type { PublicProfile } from "@/lib/public/profile";
import { cn } from "@/lib/utils";

export { prettyPhone, telHref, waHref };

/** Embed URL: the owner's "Embed a map" link, or a keyless Google Maps embed pinned to verified GPS coordinates (18.436719, 79.123160). */
export function mapEmbedSrc(p: PublicProfile | null): string {
  const info = resolveBusinessInfo(p);
  if (info.mapEmbedUrl) return info.mapEmbedUrl;
  return `https://www.google.com/maps?q=${info.coordinates.latitude},${info.coordinates.longitude}&z=17&output=embed`;
}

export function BrandsStrip() {
  const { t } = useI18n();
  const [selectedSlug, setSelectedSlug] = useState<string>(BRANDS_CATALOG[0]?.slug ?? "dell");
  const [showAllDetails, setShowAllDetails] = useState(false);

  const selected = BRANDS_CATALOG.find((b) => b.slug === selectedSlug) ?? BRANDS_CATALOG[0];
  if (!selected) return null;

  return (
    <div className="space-y-6" aria-label={t("home.brandsTitle")} data-testid="brands-preview-section">
      {/* Brand selector grid */}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-7" role="tablist" aria-label="Laptop brands">
        {BRANDS_CATALOG.map((b) => {
          const active = !showAllDetails && b.slug === selected.slug;
          return (
            <button
              key={b.slug}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setSelectedSlug(b.slug);
                setShowAllDetails(false);
              }}
              className={cn(
                "card-interactive group flex flex-col items-center justify-center rounded-xl border px-2 py-3 text-center transition-all sm:px-3 sm:py-4",
                active
                  ? "border-primary bg-primary-soft/65 shadow-sm ring-1 ring-primary/25"
                  : "border-border bg-card hover:border-primary/40",
              )}
              data-testid={`brand-tab-${b.slug}`}
            >
              <span
                className={cn(
                  "text-sm font-semibold tracking-tight transition-colors sm:text-base",
                  active ? "text-primary" : "text-foreground group-hover:text-primary",
                )}
              >
                {b.slug === "apple-macbook" ? (
                  <>
                    <span>Apple </span>
                    <span>MacBook</span>
                  </>
                ) : (
                  b.name
                )}
              </span>
              <span className="mt-1 hidden text-[11px] font-medium text-muted-foreground sm:block">
                {active ? "Previewing" : "Preview details"}
              </span>
            </button>
          );
        })}
      </div>

      {/* Mode switcher bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-medium text-muted-foreground">
          {showAllDetails
            ? `Showing full service details for all ${BRANDS_CATALOG.length} supported brands`
            : `Select any brand above to preview supported models and repairs, or view all ${BRANDS_CATALOG.length} at once.`}
        </p>
        <Button
          type="button"
          variant={showAllDetails ? "default" : "outline"}
          size="sm"
          className="rounded-full"
          onClick={() => setShowAllDetails((v) => !v)}
          data-testid="brands-toggle-all"
        >
          <LayoutGridIcon className="size-3.5" />
          {showAllDetails ? "Single Brand Preview" : "Preview All 7 Brands"}
        </Button>
      </div>

      {/* Preview content: single interactive card OR all 7 brands grid */}
      {showAllDetails ? (
        <div className="animate-tab-enter grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3" data-testid="brands-all-details">
          {BRANDS_CATALOG.map((brand) => (
            <article
              key={brand.slug}
              className="liquid-card card-interactive flex flex-col overflow-hidden rounded-2xl border border-border"
            >
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element -- local static asset */}
                <img
                  src={brand.image}
                  alt={`${brand.name} laptop repair service`}
                  loading="lazy"
                  decoding="async"
                  className="block size-full object-cover transition-transform duration-500 hover:scale-105"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy/75 via-navy/10 to-transparent"
                />
                <div className="absolute inset-x-4 bottom-3 flex items-center justify-between gap-2 text-white">
                  <span className="text-lg font-bold tracking-tight">{brand.name}</span>
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-xs">
                    {brand.commonRepairs.length} core services
                  </span>
                </div>
              </div>
              <div className="flex flex-1 flex-col p-5">
                <p className="text-xs font-semibold text-primary">{brand.series}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{brand.summary}</p>
                <ul className="mt-4 space-y-1.5">
                  {brand.commonRepairs.map((repair) => (
                    <li key={repair} className="flex items-start gap-2 text-xs text-foreground">
                      <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                      <span>{repair}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-auto flex flex-wrap gap-2 border-t border-border/70 pt-4">
                  <Button asChild size="sm">
                    <Link href={`/slot?brand=${encodeURIComponent(brand.bookingBrand)}`}>Book {brand.name}</Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/brands/${brand.slug}`}>
                      Full details <ArrowRightIcon className="size-3.5" />
                    </Link>
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div
          key={selected.slug}
          role="tabpanel"
          className="animate-tab-enter grid grid-cols-1 items-stretch overflow-hidden rounded-2xl border border-border bg-card shadow-xs lg:grid-cols-[0.9fr_1.1fr]"
          data-testid="brand-detail-preview"
        >
          <div className="group relative min-h-[240px] overflow-hidden bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- local static asset */}
            <img
              src={selected.image}
              alt={`${selected.name} laptop repair workshop preview`}
              loading="lazy"
              decoding="async"
              className="block size-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy/70 via-transparent to-transparent"
            />
            <div className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-2 text-white">
              <div className="flex items-center gap-2">
                <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-white">
                  <WrenchIcon className="size-4" aria-hidden="true" />
                </span>
                <span className="text-sm font-bold">{selected.name} Specialist Lab</span>
              </div>
              <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold backdrop-blur-xs">
                Multi-Point Bench Test
              </span>
            </div>
          </div>

          <div className="flex flex-col justify-center p-6 sm:p-8">
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">
              Supported Models · {selected.series}
            </p>
            <h3 className="mt-1.5 text-2xl font-bold tracking-tight text-foreground">
              {selected.name} Repair &amp; Upgrade Service
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{selected.summary}</p>

            <ul className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {selected.commonRepairs.map((repair) => (
                <li
                  key={repair}
                  className="flex items-start gap-2 rounded-xl border border-border/70 bg-muted/35 px-3 py-2 text-xs font-medium text-foreground"
                >
                  <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span>{repair}</span>
                </li>
              ))}
            </ul>

            <div className="mt-6 flex flex-wrap gap-3">
              <Button asChild className="press-effect">
                <Link href={`/slot?brand=${encodeURIComponent(selected.bookingBrand)}`}>
                  Book {selected.name} Repair <ArrowRightIcon className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" className="press-effect">
                <Link href={`/brands/${selected.slug}`}>
                  View {selected.name} Page <ArrowRightIcon className="size-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ContactActions({ profile, className }: { profile: PublicProfile | null; className?: string }) {
  const { t } = useI18n();
  const info = resolveBusinessInfo(profile);
  return (
    <div className={cn("flex flex-wrap gap-2.5", className)}>
      <Button asChild size="lg">
        <a href={telHref(info.primaryPhone)} data-testid="call-button">
          <PhoneIcon /> {t("visit.call")}
        </a>
      </Button>
      <Button
        asChild
        size="lg"
        variant="outline"
        className="border-success/35 text-success hover:bg-success-soft hover:text-success"
      >
        <a href={waHref(info.whatsappNumber, t("visit.waGreeting"))} target="_blank" rel="noreferrer" data-testid="whatsapp-button">
          <MessageCircleIcon /> WhatsApp
        </a>
      </Button>
      <Button asChild size="lg" variant="outline">
        <a href={info.directionsUrl} target="_blank" rel="noreferrer" data-testid="directions-button">
          <NavigationIcon /> {t("visit.directions")}
        </a>
      </Button>
    </div>
  );
}

export function VisitUs({ profile }: { profile: PublicProfile | null }) {
  const { t } = useI18n();
  const info = resolveBusinessInfo(profile);
  const embed = mapEmbedSrc(profile);
  const status = getOpenStatusIST(info.workingHours);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]" data-testid="visit-us">
      <div className="space-y-5 rounded-2xl border border-border bg-card p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
          <div>
            <p className="text-base font-semibold text-foreground">{info.businessName}</p>
            <p className="text-xs text-muted-foreground">{BUSINESS_DEFAULTS.locationLabel}</p>
          </div>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 text-xs font-semibold",
              status.isOpen ? "text-success" : "text-warning",
            )}
          >
            <span className={cn("size-2 rounded-full", status.isOpen ? "bg-success" : "bg-warning")} aria-hidden="true" />
            {status.isOpen ? "Open now" : "Currently closed"} · {status.todayLabel}
          </span>
        </div>

        <div className="flex gap-3">
          <MapPinIcon className="mt-0.5 size-5 shrink-0 text-primary" />
          <address className="not-italic text-sm">
            <p className="leading-relaxed text-foreground">{info.fullAddress}</p>
            <p className="mt-1 font-mono text-xs text-muted-foreground" data-testid="business-coordinates">
              GPS: {info.coordinatesLabel}
            </p>
            <p className="mt-1 text-xs font-semibold text-primary">
              {info.shopNumberConfirmed && info.shopNumber ? `Shop No. ${info.shopNumber}` : "Shop No. 10 & 11"}
            </p>
          </address>
        </div>

        <div className="flex gap-3">
          <PhoneIcon className="mt-0.5 size-5 shrink-0 text-primary" />
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
            {info.phones.map((n) => (
              <li key={n}>
                <a href={telHref(n)} className="font-medium tabular-nums text-foreground hover:text-primary hover:underline">
                  {prettyPhone(n)}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex gap-3">
          <ClockIcon className="mt-0.5 size-5 shrink-0 text-primary" />
          <div className="flex-1 text-sm">
            <p className="font-medium text-foreground">{info.hoursLabel}</p>
            <details className="mt-1.5 text-xs text-muted-foreground">
              <summary className="cursor-pointer font-medium text-primary hover:underline">View day-by-day hours</summary>
              <ul className="mt-2 grid grid-cols-1 gap-1 border-t border-border pt-2">
                {info.workingHours.map((h) => (
                  <li key={h.day} className="flex justify-between gap-4">
                    <span>{t(`weekdaysLong.${h.day}` as TranslationKey)}</span>
                    <span className="tabular-nums">
                      {h.open ? `${formatTime12h(h.from)} – ${formatTime12h(h.to)}` : t("contact.closed")}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 border-t border-border pt-4 text-xs font-medium text-muted-foreground">
          <a href={info.youtubeUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-foreground">
            <YoutubeIcon className="size-4 text-destructive" /> YouTube Channel
          </a>
          {info.facebookUrl ? (
            <a href={info.facebookUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-foreground">
              <FacebookIcon className="size-4 text-primary" /> {info.facebookName}
            </a>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <FacebookIcon className="size-4 text-primary" /> Facebook: {info.facebookName}
            </span>
          )}
          <a href={info.mapUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
            View Location <ExternalLinkIcon className="size-3.5" />
          </a>
        </div>

        <ContactActions profile={profile} />
      </div>

      <div className="min-h-[340px] overflow-hidden rounded-2xl border border-border bg-muted shadow-xs">
        <iframe
          title={t("visit.mapTitle")}
          src={embed}
          className="h-full min-h-[340px] w-full border-0"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
          data-testid="map-embed"
        />
      </div>
    </div>
  );
}

export interface RefurbishedItem {
  id: string;
  title: string;
  brand: string;
  model: string;
  processor: string | null;
  ramGb: number | null;
  storage: string | null;
  display: string | null;
  grade: string;
  conditionNotes: string | null;
  pricePaise: number;
  discountPaise?: number;
  warrantyMonths: number;
  images: string[];
  status: string;
}

/**
 * Saved photos are either full Firebase download links (current uploads) or bare storage paths
 * (older listings). Both become a working public URL; full links are never wrapped twice.
 */
export function refurbishedImageUrl(bucket: string | null, image: string | null | undefined): string | null {
  const trimmed = typeof image === "string" ? image.trim() : "";
  if (!trimmed) return null;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/")) return trimmed;
  return bucket ? `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(trimmed)}?alt=media` : null;
}

export function RefurbishedPrice({ pricePaise, discountPaise = 0, size = "md" }: { pricePaise: number; discountPaise?: number; size?: "md" | "lg" }) {
  const { t } = useI18n();
  const safePrice = Number.isFinite(pricePaise) && pricePaise > 0 ? pricePaise : 0;
  const hasDiscount = Number.isFinite(discountPaise) && discountPaise > 0 && discountPaise < safePrice;
  const final = safePrice - (hasDiscount ? discountPaise : 0);
  const off = hasDiscount && safePrice > 0 ? Math.round(((safePrice - final) / safePrice) * 100) : 0;
  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-2">
        <p className={cn("font-bold tracking-tight tabular-nums text-navy dark:text-foreground", size === "lg" ? "text-3xl" : "text-xl")} data-testid="refurb-price">
          <Money paise={final} />
        </p>
        {hasDiscount ? (
          <span className="text-[11px] font-medium text-muted-foreground">{t("refurbished.sellingPrice")}</span>
        ) : null}
      </div>
      {off > 0 ? (
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">{t("refurbished.originalPrice")}:</span>
          <span className="text-muted-foreground line-through tabular-nums"><Money paise={pricePaise} /></span>
          <span className="rounded bg-success-soft px-1.5 py-0.5 font-semibold text-success">{off}% off</span>
        </p>
      ) : null}
    </div>
  );
}

function RefurbishedImage({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-2 bg-muted text-muted-foreground">
        <LaptopIcon className="size-10 opacity-60" />
        <span className="text-xs">Photo unavailable</span>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- Firebase Storage URL, no image optimizer configured
    <img src={src} alt={alt} className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
  );
}

export function RefurbishedGrid({ items, bucket, whatsapp }: { items: RefurbishedItem[]; bucket: string | null; whatsapp: string | null }) {
  const { t } = useI18n();
  const waNumber = whatsapp || BUSINESS_DEFAULTS.whatsappNumber;
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="refurbished-grid">
      {items.map((l) => {
        const validImages = (Array.isArray(l.images) ? l.images : [])
          .map((img) => refurbishedImageUrl(bucket, img))
          .filter((u): u is string => Boolean(u));
        const src = validImages[0] ?? null;
        const href = `/refurbished/${encodeURIComponent(l.id)}`;
        const ramAndStorage = [l.ramGb ? `${l.ramGb} GB RAM` : null, l.storage].filter(Boolean).join(" · ");
        return (
          <article key={l.id} className="liquid-card card-interactive group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs" data-testid="refurb-card">
            <Link href={href} className="relative block aspect-[4/3] overflow-hidden bg-muted" aria-label={`${l.title} — ${t("refurbished.viewDetails")}`}>
              <RefurbishedImage key={src ?? "none"} src={src} alt={`${l.brand} ${l.model} — ${l.title}`} />
              <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-background/90 px-2.5 py-0.5 text-[11px] font-semibold text-success shadow-xs backdrop-blur-xs" data-testid="refurb-availability">
                <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
                {t(`refurbished.statuses.${l.status}` as TranslationKey)}
              </span>
              {validImages.length > 1 ? (
                <span className="absolute right-3 bottom-3 rounded-md bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white">{validImages.length} photos</span>
              ) : null}
            </Link>
            <div className="flex flex-1 flex-col gap-2.5 p-5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <p className="font-semibold text-primary">
                  {l.brand} · {l.model}
                </p>
                <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {t(`refurbished.grades.${l.grade}` as TranslationKey)}
                </span>
              </div>
              <h3 className="text-base font-bold leading-snug text-foreground">
                <Link href={href} className="hover:text-primary hover:underline">{l.title}</Link>
              </h3>
              <dl className="grid grid-cols-1 gap-1 rounded-xl border border-border/60 bg-muted/30 px-3 py-2 text-xs">
                {l.processor ? (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted-foreground">{t("refurbished.processor")}</dt>
                    <dd className="font-medium text-foreground text-right">{l.processor}</dd>
                  </div>
                ) : null}
                {ramAndStorage ? (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted-foreground">RAM &amp; {t("refurbished.storage")}</dt>
                    <dd className="font-medium text-foreground text-right">{ramAndStorage}</dd>
                  </div>
                ) : null}
                {l.display ? (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted-foreground">{t("refurbished.display")}</dt>
                    <dd className="font-medium text-foreground text-right">{l.display}</dd>
                  </div>
                ) : null}
              </dl>
              <div className="mt-auto space-y-1.5 border-t border-border/70 pt-3.5">
                <RefurbishedPrice pricePaise={l.pricePaise} discountPaise={l.discountPaise} />
                <p className="flex items-center gap-1.5 text-xs font-medium text-success">
                  <ShieldCheckIcon className="size-3.5 shrink-0" />
                  {l.warrantyMonths > 0 ? t("refurbished.warrantyBadge", { months: l.warrantyMonths }) : t("refurbished.noWarranty")}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button asChild size="sm" variant="outline">
                  <Link href={href}>{t("refurbished.viewDetails")}</Link>
                </Button>
                <Button asChild size="sm" className="bg-success text-success-foreground hover:bg-success/90">
                  <a href={waHref(waNumber, t("refurbished.enquiry", { title: l.title }))} target="_blank" rel="noreferrer">
                    <MessageCircleIcon className="size-3.5" /> {t("refurbished.enquireWhatsapp")}
                  </a>
                </Button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

/** Photo gallery for a refurbished laptop's details page. */
export function RefurbishedGallery({ images, title }: { images: string[]; title: string }) {
  const [active, setActive] = useState(0);
  const current = images[active] ?? null;
  return (
    <div className="space-y-3" data-testid="refurb-gallery">
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-border bg-muted">
        <RefurbishedImage key={current ?? "none"} src={current} alt={`${title} — photo ${active + 1}`} />
      </div>
      {images.length > 1 ? (
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
          {images.map((src, i) => (
            <button key={src} type="button" onClick={() => setActive(i)} aria-label={`Photo ${i + 1}`} aria-pressed={i === active} className={cn("aspect-square overflow-hidden rounded-lg border-2 bg-muted transition-colors", i === active ? "border-primary" : "border-transparent hover:border-border")}>
              {/* eslint-disable-next-line @next/next/no-img-element -- Firebase Storage URL */}
              <img src={src} alt="" className="size-full object-cover" loading="lazy" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function WarrantyNote({ days }: { days: number | null }) {
  const { t } = useI18n();
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <BadgeCheckIcon className="size-4 text-success" /> {days ? t("home.values.warranty.bodyDays", { days }) : t("home.values.warranty.body")}
    </p>
  );
}

/** Floating WhatsApp button using configured WhatsApp number or verified default. */
export function FloatingWhatsApp({ number }: { number: string | null }) {
  const { t } = useI18n();
  const target = number || BUSINESS_DEFAULTS.whatsappNumber;
  return (
    <a
      href={waHref(target, t("visit.waGreeting"))}
      target="_blank"
      rel="noreferrer"
      aria-label={t("visit.chatWhatsapp")}
      className="fixed right-4 bottom-4 z-40 flex size-13 items-center justify-center rounded-full bg-success text-success-foreground shadow-lg transition-transform duration-200 hover:scale-105 active:scale-95 focus-visible:ring-4 focus-visible:ring-ring focus-visible:outline-none"
    >
      <MessageCircleIcon className="size-6" />
    </a>
  );
}
