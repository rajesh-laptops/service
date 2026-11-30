"use client";

import { BadgeCheckIcon, ClockIcon, ExternalLinkIcon, LaptopIcon, MapPinIcon, MessageCircleIcon, NavigationIcon, PhoneIcon, ShieldCheckIcon } from "lucide-react";
import { Money } from "@/components/app/money";
import { Button } from "@/components/ui/button";
import { BUSINESS_DEFAULTS } from "@/config/business";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import type { PublicProfile } from "@/lib/public/profile";
import { cn } from "@/lib/utils";

export const telHref = (phone: string) => `tel:${phone.startsWith("+") ? phone : `+91${phone}`}`;
export const waHref = (phone: string, text?: string) => `https://wa.me/${phone.replace(/[^\d]/g, "").replace(/^(?!91)(\d{10})$/, "91$1")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
export const prettyPhone = (phone: string) => {
  const d = phone.replace(/[^\d]/g, "").slice(-10);
  return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : phone;
};

/** Embed URL: the owner's "Embed a map" link, or a keyless Google Maps embed of the saved address. */
export function mapEmbedSrc(p: PublicProfile | null): string | null {
  if (p?.mapEmbedUrl) return p.mapEmbedUrl;
  if (p?.address) return `https://www.google.com/maps?q=${encodeURIComponent(`${p.businessName ?? BUSINESS_DEFAULTS.name}, ${p.address}`)}&output=embed`;
  return null;
}

export function BrandsStrip() {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3" aria-label={t("home.brandsTitle")}>
      {BUSINESS_DEFAULTS.brands.map((b) => (
        <span key={b} className="text-lg font-semibold tracking-tight text-muted-foreground/80 transition-colors hover:text-foreground sm:text-xl">{b}</span>
      ))}
    </div>
  );
}

export function ContactActions({ profile, className }: { profile: PublicProfile | null; className?: string }) {
  const { t } = useI18n();
  const phone = profile?.phone;
  const wa = profile?.whatsappNumber ?? profile?.phone;
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {phone ? <Button asChild size="lg"><a href={telHref(phone)} data-testid="call-button"><PhoneIcon /> {t("visit.call")}</a></Button> : null}
      {wa ? <Button asChild size="lg" variant="outline" className="border-emerald-600/40 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"><a href={waHref(wa, t("visit.waGreeting"))} target="_blank" rel="noreferrer" data-testid="whatsapp-button"><MessageCircleIcon /> WhatsApp</a></Button> : null}
      <Button asChild size="lg" variant="outline"><a href={profile?.mapUrl ?? BUSINESS_DEFAULTS.mapUrl} target="_blank" rel="noreferrer" data-testid="directions-button"><NavigationIcon /> {t("visit.directions")}</a></Button>
    </div>
  );
}

export function VisitUs({ profile }: { profile: PublicProfile | null }) {
  const { t } = useI18n();
  const p = profile?.configured ? profile : null;
  const embed = mapEmbedSrc(p);
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]" data-testid="visit-us">
      <div className="space-y-5 rounded-2xl border border-border bg-card p-6">
        {p?.address ? (
          <div className="flex gap-3">
            <MapPinIcon className="mt-0.5 size-5 shrink-0 text-primary" />
            <address className="not-italic">
              <p className="font-semibold">{p.businessName}</p>
              {p.streetAddress ? <p className="text-sm text-muted-foreground">{p.streetAddress}</p> : null}
              {p.landmark ? <p className="text-sm text-muted-foreground">{p.landmark}</p> : null}
              <p className="text-sm text-muted-foreground">{[p.city, p.state, p.pincode].filter(Boolean).join(", ")}</p>
            </address>
          </div>
        ) : (
          <p className="flex gap-3 text-sm text-muted-foreground"><MapPinIcon className="size-5 shrink-0 text-primary" /> {t("visit.addressOnMap")}</p>
        )}
        {p?.phone || p?.alternatePhone ? (
          <div className="flex gap-3">
            <PhoneIcon className="mt-0.5 size-5 shrink-0 text-primary" />
            <ul className="space-y-1 text-sm">
              {[p.phone, p.alternatePhone].filter((x): x is string => !!x).map((n) => <li key={n}><a href={telHref(n)} className="font-medium hover:underline">{prettyPhone(n)}</a></li>)}
            </ul>
          </div>
        ) : null}
        {p?.workingHours ? (
          <div className="flex gap-3">
            <ClockIcon className="mt-0.5 size-5 shrink-0 text-primary" />
            <ul className="grid flex-1 gap-1 text-sm">
              {p.workingHours.map((h) => (
                <li key={h.day} className="flex justify-between gap-4"><span>{t(`weekdaysLong.${h.day}` as TranslationKey)}</span><span className="text-muted-foreground">{h.open ? `${h.from} – ${h.to}` : t("contact.closed")}</span></li>
              ))}
            </ul>
          </div>
        ) : null}
        <ContactActions profile={p} />
      </div>
      <div className="min-h-[320px] overflow-hidden rounded-2xl border border-border bg-muted">
        {embed ? (
          <iframe title={t("visit.mapTitle")} src={embed} className="h-full min-h-[320px] w-full border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen data-testid="map-embed" />
        ) : (
          <a href={p?.mapUrl ?? BUSINESS_DEFAULTS.mapUrl} target="_blank" rel="noreferrer" className="group flex h-full min-h-[320px] flex-col items-center justify-center gap-3 bg-[radial-gradient(circle_at_30%_20%,rgba(37,99,235,0.15),transparent_60%)] p-8 text-center" data-testid="map-link">
            <span className="flex size-14 items-center justify-center rounded-full bg-primary text-white shadow-lg shadow-primary/30"><MapPinIcon className="size-7" /></span>
            <span className="font-semibold">{t("visit.openMap")}</span>
            <span className="inline-flex items-center gap-1 text-sm text-primary group-hover:underline">Google Maps <ExternalLinkIcon className="size-3.5" /></span>
          </a>
        )}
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

export function RefurbishedGrid({ items, bucket, whatsapp }: { items: RefurbishedItem[]; bucket: string | null; whatsapp: string | null }) {
  const { t } = useI18n();
  const img = (path: string) => (bucket ? `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media` : null);
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="refurbished-grid">
      {items.map((l) => {
        const src = l.images[0] ? img(l.images[0]) : null;
        return (
          <article key={l.id} className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card">
            <div className="relative aspect-[4/3] bg-muted">
              {src ? (
                // eslint-disable-next-line @next/next/no-img-element -- Firebase Storage URL, no image optimizer configured
                <img src={src} alt={l.title} className="size-full object-cover" loading="lazy" />
              ) : (
                <div className="flex size-full items-center justify-center text-muted-foreground"><LaptopIcon className="size-12" /></div>
              )}
              {l.status === "reserved" ? <span className="absolute top-3 left-3 rounded-full bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white">{t("refurbished.statuses.reserved")}</span> : null}
            </div>
            <div className="flex flex-1 flex-col gap-2 p-5">
              <p className="text-xs font-medium text-primary">{l.brand} · {t(`refurbished.grades.${l.grade}` as TranslationKey)}</p>
              <h3 className="font-semibold">{l.title}</h3>
              <p className="text-sm text-muted-foreground">{[l.processor, l.ramGb ? `${l.ramGb} GB RAM` : null, l.storage, l.display].filter(Boolean).join(" · ")}</p>
              {l.conditionNotes ? <p className="text-sm text-muted-foreground">{l.conditionNotes}</p> : null}
              <div className="mt-auto flex items-end justify-between gap-3 pt-3">
                <div>
                  <p className="text-xl font-semibold"><Money paise={l.pricePaise} /></p>
                  {l.warrantyMonths > 0 ? <p className="flex items-center gap-1 text-xs text-success"><ShieldCheckIcon className="size-3.5" /> {t("refurbished.warrantyBadge", { months: l.warrantyMonths })}</p> : null}
                </div>
                {whatsapp ? <Button asChild size="sm"><a href={waHref(whatsapp, t("refurbished.enquiry", { title: l.title }))} target="_blank" rel="noreferrer">{t("refurbished.enquire")}</a></Button> : null}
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
    <p className="flex items-center gap-2 text-sm text-muted-foreground"><BadgeCheckIcon className="size-4 text-success" /> {days ? t("home.values.warranty.bodyDays", { days }) : t("home.values.warranty.body")}</p>
  );
}

/** Floating WhatsApp button (only when a WhatsApp number is configured). */
export function FloatingWhatsApp({ number }: { number: string | null }) {
  const { t } = useI18n();
  if (!number) return null;
  return (
    <a href={waHref(number, t("visit.waGreeting"))} target="_blank" rel="noreferrer" aria-label={t("visit.chatWhatsapp")}
      className="fixed right-4 bottom-4 z-40 flex size-14 items-center justify-center rounded-full bg-emerald-500 text-white shadow-xl shadow-emerald-500/30 transition-transform hover:scale-105 focus-visible:ring-4 focus-visible:ring-emerald-300 focus-visible:outline-none">
      <MessageCircleIcon className="size-7" />
    </a>
  );
}
