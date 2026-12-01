"use client";

import {
  BadgeCheckIcon,
  ClockIcon,
  ExternalLinkIcon,
  FacebookIcon,
  LaptopIcon,
  MapPinIcon,
  MessageCircleIcon,
  NavigationIcon,
  PhoneIcon,
  ShieldCheckIcon,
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

/** Embed URL: the owner's "Embed a map" link, or a keyless Google Maps embed of the verified Karimnagar address. */
export function mapEmbedSrc(p: PublicProfile | null): string {
  const info = resolveBusinessInfo(p);
  if (info.mapEmbedUrl) return info.mapEmbedUrl;
  return `https://www.google.com/maps?q=${encodeURIComponent(`${info.businessName}, ${info.fullAddress}`)}&output=embed`;
}

export function BrandsStrip() {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7" aria-label={t("home.brandsTitle")}>
      {BRANDS_CATALOG.map((b) => (
        <Link
          key={b.slug}
          href={`/brands/${b.slug}`}
          className="group flex flex-col items-center justify-center rounded-xl border border-border bg-card px-4 py-4 text-center transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm"
        >
          <span className="text-base font-semibold tracking-tight text-foreground group-hover:text-primary">{b.name}</span>
          <span className="mt-1 text-[11px] text-muted-foreground">View service</span>
        </Link>
      ))}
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
        className="border-emerald-600/40 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
      >
        <a href={waHref(info.whatsappNumber, t("visit.waGreeting"))} target="_blank" rel="noreferrer" data-testid="whatsapp-button">
          <MessageCircleIcon /> WhatsApp
        </a>
      </Button>
      <Button asChild size="lg" variant="outline">
        <a href={info.mapUrl} target="_blank" rel="noreferrer" data-testid="directions-button">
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
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]" data-testid="visit-us">
      <div className="space-y-5 rounded-2xl border border-border bg-card p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
          <div>
            <p className="text-base font-semibold text-foreground">{info.businessName}</p>
            <p className="text-xs text-muted-foreground">{BUSINESS_DEFAULTS.locationLabel}</p>
          </div>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 text-xs font-semibold",
              status.isOpen ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400",
            )}
          >
            <span className={cn("size-2 rounded-full", status.isOpen ? "bg-emerald-500" : "bg-amber-500")} aria-hidden="true" />
            {status.isOpen ? "Open now" : "Currently closed"} · {status.todayLabel}
          </span>
        </div>

        <div className="flex gap-3">
          <MapPinIcon className="mt-0.5 size-5 shrink-0 text-primary" />
          <address className="not-italic text-sm">
            <p className="leading-relaxed text-foreground">{info.fullAddress}</p>
            {info.shopNumberConfirmed && info.shopNumber ? (
              <p className="mt-1 text-xs font-medium text-muted-foreground">Shop No.: {info.shopNumber}</p>
            ) : (
              <p className="mt-1.5 rounded-md bg-warning-soft px-2.5 py-1.5 text-xs text-warning-soft-foreground">
                Shop No. 10 / 11 — pending confirmation (editable in Admin → Settings).
              </p>
            )}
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
            <p className="font-medium text-foreground">Monday – Sunday, 9:00 AM – 9:00 PM (IST)</p>
            <details className="mt-1.5 text-xs text-muted-foreground">
              <summary className="cursor-pointer font-medium text-primary hover:underline">View day-by-day hours</summary>
              <ul className="mt-2 grid gap-1 border-t border-border pt-2">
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
            <YoutubeIcon className="size-4 text-red-600" /> YouTube Channel
          </a>
          {info.facebookUrl ? (
            <a href={info.facebookUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-foreground">
              <FacebookIcon className="size-4 text-blue-600" /> {info.facebookName}
            </a>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <FacebookIcon className="size-4 text-blue-600" /> Facebook: {info.facebookName}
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
  warrantyMonths: number;
  images: string[];
  status: string;
}

function RefurbishedImage({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-2 bg-muted text-muted-foreground">
        <LaptopIcon className="size-10 opacity-60" />
        <span className="text-xs">In-store inspection photo available</span>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- Firebase Storage URL, no image optimizer configured
    <img src={src} alt={alt} className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" loading="lazy" onError={() => setFailed(true)} />
  );
}

export function RefurbishedGrid({ items, bucket, whatsapp }: { items: RefurbishedItem[]; bucket: string | null; whatsapp: string | null }) {
  const { t } = useI18n();
  const waNumber = whatsapp || BUSINESS_DEFAULTS.whatsappNumber;
  const img = (path: string) => (bucket ? `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media` : null);
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="refurbished-grid">
      {items.map((l) => {
        const src = l.images[0] ? img(l.images[0]) : null;
        return (
          <article key={l.id} className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md">
            <div className="relative aspect-[4/3] overflow-hidden bg-muted">
              <RefurbishedImage src={src} alt={l.title} />
              {l.status === "reserved" ? (
                <span className="absolute top-3 left-3 rounded-md bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white">
                  {t("refurbished.statuses.reserved")}
                </span>
              ) : null}
            </div>
            <div className="flex flex-1 flex-col gap-2 p-5">
              <p className="text-xs font-medium text-primary">
                {l.brand} · {t(`refurbished.grades.${l.grade}` as TranslationKey)}
              </p>
              <h3 className="font-semibold text-foreground">{l.title}</h3>
              <p className="text-sm text-muted-foreground">
                {[l.processor, l.ramGb ? `${l.ramGb} GB RAM` : null, l.storage, l.display].filter(Boolean).join(" · ")}
              </p>
              {l.conditionNotes ? <p className="text-sm text-muted-foreground">{l.conditionNotes}</p> : null}
              <div className="mt-auto flex items-end justify-between gap-3 border-t border-border/70 pt-3.5">
                <div>
                  <p className="text-xl font-semibold tabular-nums">
                    <Money paise={l.pricePaise} />
                  </p>
                  {l.warrantyMonths > 0 ? (
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-success">
                      <ShieldCheckIcon className="size-3.5" /> {t("refurbished.warrantyBadge", { months: l.warrantyMonths })}
                    </p>
                  ) : null}
                </div>
                <Button asChild size="sm">
                  <a href={waHref(waNumber, t("refurbished.enquiry", { title: l.title }))} target="_blank" rel="noreferrer">
                    {t("refurbished.enquire")}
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
      className="fixed right-4 bottom-4 z-40 flex size-13 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-900/25 transition-transform hover:scale-105 focus-visible:ring-4 focus-visible:ring-emerald-300 focus-visible:outline-none"
    >
      <MessageCircleIcon className="size-6" />
    </a>
  );
}
