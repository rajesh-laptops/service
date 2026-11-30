import {
  ArrowRightIcon,
  BadgeCheckIcon,
  CalendarCheck2Icon,
  ClipboardCheckIcon,
  LockKeyholeIcon,
  MessageCircleIcon,
  PackageCheckIcon,
  ScanSearchIcon,
  ShieldCheckIcon,
  WrenchIcon,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CATEGORY_ICONS } from "@/features/public/categories";
import { QuickTrack } from "@/features/public/track";
import { Section, SectionHeading } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadPublicProfile } from "@/lib/public/profile";
import { BrandsStrip, RefurbishedGrid, VisitUs } from "@/features/public/business";
import { ReviewsMarquee, Stars } from "@/features/public/reviews";
import { loadPublicReviews, loadRefurbished } from "@/lib/public/content";
import { clientEnv } from "@/lib/env/client-env";

const FEATURED = ["display", "battery", "keyboard", "motherboard", "not_turning_on", "overheating", "data_recovery", "water_damage"] as const;

function HeroVisual({ labels }: { labels: { title: string; steps: string[] } }) {
  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-none" aria-hidden="true">
      <div className="absolute -inset-8 rounded-[2.5rem] bg-gradient-to-tr from-primary/30 via-indigo-500/20 to-cyan-400/20 blur-3xl" />
      <div className="relative">
        <svg viewBox="0 0 440 300" className="w-full drop-shadow-2xl">
          <defs>
            <linearGradient id="lid" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1e293b" /><stop offset="1" stopColor="#0f172a" /></linearGradient>
            <linearGradient id="scr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1d4ed8" /><stop offset="0.55" stopColor="#4f46e5" /><stop offset="1" stopColor="#0891b2" /></linearGradient>
            <linearGradient id="base" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#cbd5e1" /><stop offset="1" stopColor="#64748b" /></linearGradient>
          </defs>
          <rect x="60" y="14" width="320" height="214" rx="14" fill="url(#lid)" />
          <rect x="74" y="28" width="292" height="186" rx="6" fill="url(#scr)" />
          <g opacity="0.9" fill="#fff">
            <rect x="96" y="54" width="120" height="10" rx="5" opacity="0.9" />
            <rect x="96" y="74" width="180" height="7" rx="3.5" opacity="0.45" />
            <rect x="96" y="88" width="150" height="7" rx="3.5" opacity="0.45" />
          </g>
          <g transform="translate(96 118)">
            {[0, 1, 2, 3, 4].map((i) => (
              <g key={i} transform={`translate(${i * 58} 0)`}>
                {i < 4 ? <rect x="10" y="9" width="48" height="3" rx="1.5" fill="#fff" opacity={i < 3 ? 0.85 : 0.3} /> : null}
                <circle cx="10" cy="10" r="10" fill={i < 3 ? "#fff" : "rgba(255,255,255,0.25)"} />
                {i < 3 ? <path d="M5.5 10.5l3 3 6-6.5" stroke="#4338ca" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
              </g>
            ))}
          </g>
          <rect x="96" y="160" width="96" height="30" rx="8" fill="#fff" opacity="0.95" />
          <rect x="202" y="160" width="70" height="30" rx="8" fill="#fff" opacity="0.18" />
          <path d="M20 232h400l-24 26a14 14 0 0 1-10 4H54a14 14 0 0 1-10-4z" fill="url(#base)" />
          <rect x="180" y="232" width="80" height="6" rx="3" fill="#475569" opacity="0.5" />
        </svg>
        <div className="absolute -bottom-4 left-0 w-60 rounded-2xl border border-white/10 bg-slate-900/90 p-4 text-white shadow-2xl backdrop-blur sm:-left-6">
          <p className="text-xs font-medium text-slate-400">{labels.title}</p>
          <ol className="mt-3 space-y-2">
            {labels.steps.map((s, i) => (
              <li key={s} className="flex items-center gap-2.5 text-sm">
                <span className={i < 3 ? "flex size-5 items-center justify-center rounded-full bg-emerald-500/90" : "size-5 rounded-full border border-white/25"}>
                  {i < 3 ? <svg viewBox="0 0 20 20" className="size-3"><path d="M5 10.5l3 3 7-7" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" /></svg> : null}
                </span>
                <span className={i < 3 ? "text-white" : "text-slate-400"}>{s}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

export default async function HomePage() {
  const { t } = await getServerTranslator();
  const [profile, reviewData, refurbished] = await Promise.all([loadPublicProfile(), loadPublicReviews(), loadRefurbished()]);
  const p = profile?.configured ? profile : null;
  const warrantyDays = profile?.warrantyDays ?? null;
  const steps = [
    { icon: CalendarCheck2Icon, title: t("home.steps.book.title"), body: t("home.steps.book.body") },
    { icon: ScanSearchIcon, title: t("home.steps.diagnose.title"), body: t("home.steps.diagnose.body") },
    { icon: ClipboardCheckIcon, title: t("home.steps.approve.title"), body: t("home.steps.approve.body") },
    { icon: WrenchIcon, title: t("home.steps.repair.title"), body: t("home.steps.repair.body") },
    { icon: PackageCheckIcon, title: t("home.steps.collect.title"), body: t("home.steps.collect.body") },
  ];
  const values = [
    { icon: ClipboardCheckIcon, title: t("home.values.estimates.title"), body: t("home.values.estimates.body") },
    { icon: MessageCircleIcon, title: t("home.values.updates.title"), body: t("home.values.updates.body") },
    { icon: ShieldCheckIcon, title: t("home.values.warranty.title"), body: warrantyDays ? t("home.values.warranty.bodyDays", { days: warrantyDays }) : t("home.values.warranty.body") },
    { icon: LockKeyholeIcon, title: t("home.values.data.title"), body: t("home.values.data.body") },
  ];
  return (
    <>
      <section className="relative overflow-hidden bg-[#0b1220] text-white">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(60rem_30rem_at_80%_-10%,rgba(37,99,235,0.35),transparent),radial-gradient(40rem_24rem_at_0%_110%,rgba(8,145,178,0.25),transparent)]" />
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-4 pt-16 pb-24 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-24 lg:pb-32">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-slate-300">
              <BadgeCheckIcon className="size-3.5 text-emerald-400" /> {t("home.badge")}
            </span>
            <h1 className="mt-6 text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
              {t("home.title")} <span className="bg-gradient-to-r from-sky-300 via-blue-400 to-indigo-300 bg-clip-text text-transparent">{t("home.titleAccent")}</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-300">{t("home.subtitle")}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="h-12 px-6 text-base shadow-lg shadow-primary/30" data-testid="hero-book"><Link href="/book-repair"><CalendarCheck2Icon /> {t("site.bookSlot")}</Link></Button>
              <Button asChild size="lg" variant="outline" className="h-12 border-white/20 bg-white/5 px-6 text-base text-white hover:bg-white/10 hover:text-white"><Link href="/track">{t("site.nav.track")} <ArrowRightIcon /></Link></Button>
            </div>
            {p?.phone ? (
              <p className="mt-6 text-sm text-slate-400">
                {t("home.callUs")} <a href={`tel:+91${p.phone.replace(/[^\d]/g, "").slice(-10)}`} className="font-semibold text-white hover:underline">{`+91 ${p.phone.replace(/[^\d]/g, "").slice(-10)}`}</a>
              </p>
            ) : null}
          </div>
          <HeroVisual labels={{ title: t("home.visual.title"), steps: [t("home.steps.book.title"), t("home.steps.diagnose.title"), t("home.steps.approve.title"), t("home.steps.repair.title"), t("home.steps.collect.title")] }} />
        </div>
      </section>

      <div className="relative z-10 mx-auto -mt-12 max-w-4xl px-4 sm:px-6">
        <div className="rounded-2xl border border-border bg-card p-5 shadow-xl sm:p-6">
          <p className="mb-3 text-sm font-semibold">{t("home.trackTitle")}</p>
          <QuickTrack />
        </div>
      </div>

      <section className="mx-auto max-w-6xl px-4 pt-14 sm:px-6" aria-labelledby="brands-title">
        <p id="brands-title" className="mb-5 text-center text-sm font-medium text-muted-foreground">{t("home.brandsTitle")}</p>
        <BrandsStrip />
      </section>

      <Section id="services">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading eyebrow={t("home.servicesEyebrow")} title={t("home.servicesTitle")} />
          <Button asChild variant="ghost"><Link href="/services">{t("home.allServices")} <ArrowRightIcon /></Link></Button>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURED.map((c) => {
            const Icon = CATEGORY_ICONS[c];
            return (
              <Link key={c} href={`/book-repair`} className="group rounded-2xl border border-border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg">
                <span className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary transition-colors group-hover:bg-primary group-hover:text-white"><Icon className="size-5" /></span>
                <h3 className="mt-4 font-semibold">{t(`categories.${c}`)}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{t(`services.blurbs.${c}`)}</p>
              </Link>
            );
          })}
        </div>
      </Section>

      <section className="border-y border-border bg-muted/40">
        <Section>
          <SectionHeading center eyebrow={t("home.processEyebrow")} title={t("home.processTitle")} />
          <ol className="mt-12 grid gap-6 md:grid-cols-5">
            {steps.map((s, i) => (
              <li key={s.title} className="relative rounded-2xl border border-border bg-card p-5">
                <span className="text-xs font-semibold text-muted-foreground">0{i + 1}</span>
                <s.icon className="mt-3 size-6 text-primary" />
                <h3 className="mt-3 font-semibold">{s.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
              </li>
            ))}
          </ol>
        </Section>
      </section>

      <Section>
        <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <SectionHeading eyebrow={t("home.valuesEyebrow")} title={t("home.valuesTitle")} description={t("home.valuesDescription")} />
          <div className="grid gap-4 sm:grid-cols-2">
            {values.map((v) => (
              <div key={v.title} className="rounded-2xl border border-border bg-card p-6">
                <v.icon className="size-6 text-primary" />
                <h3 className="mt-4 font-semibold">{v.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{v.body}</p>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {refurbished.length ? (
        <section className="border-y border-border bg-muted/40" id="refurbished">
          <Section>
            <SectionHeading eyebrow={t("home.refurbishedEyebrow")} title={t("home.refurbishedTitle")} description={t("home.refurbishedDescription")} />
            <div className="mt-10"><RefurbishedGrid items={refurbished} bucket={clientEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? null} whatsapp={p?.whatsappNumber ?? p?.phone ?? null} /></div>
          </Section>
        </section>
      ) : null}

      {reviewData.reviews.length ? (
        <Section id="reviews">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <SectionHeading eyebrow={t("reviews.eyebrow")} title={t("reviews.title")} />
            <div className="flex items-center gap-3">
              {reviewData.summary.average !== null ? (
                <p className="flex items-center gap-2 text-sm"><span className="text-2xl font-semibold">{reviewData.summary.average.toFixed(1)}</span><Stars rating={Math.round(reviewData.summary.average)} /><span className="text-muted-foreground">{t("reviews.basedOn", { count: reviewData.summary.rated })}</span></p>
              ) : null}
              <Button asChild variant="ghost"><Link href="/reviews">{t("reviews.viewAll")} <ArrowRightIcon /></Link></Button>
            </div>
          </div>
          <div className="mt-10"><ReviewsMarquee reviews={reviewData.reviews.slice(0, 20)} /></div>
        </Section>
      ) : null}

      <Section id="visit" className={reviewData.reviews.length ? "pt-0" : undefined}>
        <SectionHeading eyebrow={t("visit.eyebrow")} title={t("visit.title")} />
        <div className="mt-10"><VisitUs profile={profile} /></div>
      </Section>

      <Section className="pt-0">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-indigo-600 to-blue-800 px-6 py-12 text-white sm:px-12 sm:py-16">
          <div aria-hidden className="absolute -right-20 -top-20 size-72 rounded-full bg-white/10 blur-2xl" />
          <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("home.ctaTitle")}</h2>
              <p className="mt-2 max-w-xl text-blue-100">{t("home.ctaBody")}</p>
            </div>
            <Button asChild size="lg" variant="secondary" className="h-12 px-6 text-base"><Link href="/book-repair"><CalendarCheck2Icon /> {t("site.bookSlot")}</Link></Button>
          </div>
        </div>
      </Section>
    </>
  );
}
