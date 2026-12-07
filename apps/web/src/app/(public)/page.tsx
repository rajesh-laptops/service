import type { Metadata } from "next";
import {
  ArrowRightIcon,
  BatteryChargingIcon,
  CalendarCheck2Icon,
  CheckCircle2Icon,
  ClockIcon,
  CpuIcon,
  DatabaseBackupIcon,
  ExternalLinkIcon,
  FanIcon,
  FlameIcon,
  HardDriveIcon,
  KeyboardIcon,
  LaptopIcon,
  MemoryStickIcon,
  MessageCircleIcon,
  MonitorCogIcon,
  MonitorIcon,
  PlugZapIcon,
  PowerOffIcon,
  SearchIcon,
  ShieldCheckIcon,
  SparklesIcon,
  StarIcon,
  WrenchIcon,
  ZapIcon,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { prettyPhone, resolveBusinessInfo, waHref } from "@/config/business";
import { HOME_FAQS } from "@/config/services-catalog";
import { BrandsStrip, RefurbishedGrid, VisitUs } from "@/features/public/business";
import { FaqAccordion } from "@/features/public/faq-accordion";
import { RefurbishedShowcaseImage } from "@/features/public/refurbished-hero-image";
import { LiveHomeReviewsSection, Stars } from "@/features/public/reviews";
import { Section, SectionHeading } from "@/features/public/section";
import { LandingIntro } from "@/features/public/laptop-intro";
import { FaqJsonLd } from "@/features/public/seo";
import { clientEnv } from "@/lib/env/client-env";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadCustomerReviews, loadPublicRefurbished, loadPublicReviews } from "@/lib/public/content";
import { loadPublicProfile } from "@/lib/public/profile";

export const dynamic = "force-dynamic";

const PROCESS_STEP_KEYS = [
  { num: "01", titleKey: "homePage.step1Title", bodyKey: "homePage.step1Body" },
  { num: "02", titleKey: "homePage.step2Title", bodyKey: "homePage.step2Body" },
  { num: "03", titleKey: "homePage.step3Title", bodyKey: "homePage.step3Body" },
  { num: "04", titleKey: "homePage.step4Title", bodyKey: "homePage.step4Body" },
  { num: "05", titleKey: "homePage.step5Title", bodyKey: "homePage.step5Body" },
] as const;

const HOME_SERVICES = [
  { key: "power", slug: "chip-level-motherboard-repair", icon: CpuIcon, tone: "bg-primary-soft text-primary" },
  { key: "noPower", slug: "laptop-not-powering-on", icon: PowerOffIcon, tone: "bg-brand-accent-soft text-brand-accent" },
  { key: "charging", slug: "charging-port-dc-jack-repair", icon: PlugZapIcon, tone: "bg-primary-soft text-primary" },
  { key: "powerIc", slug: "power-ic-motherboard-diagnosis", icon: ZapIcon, tone: "bg-purple-soft text-purple" },
  { key: "screen", slug: "laptop-screen-replacement", icon: MonitorIcon, tone: "bg-primary-soft text-primary" },
  { key: "battery", slug: "battery-replacement", icon: BatteryChargingIcon, tone: "bg-success-soft text-success" },
  { key: "hinge", slug: "hinge-body-panel-repair", icon: WrenchIcon, tone: "bg-brand-accent-soft text-brand-accent" },
  { key: "fan", slug: "cooling-fan-overheating-repair", icon: FanIcon, tone: "bg-primary-soft text-primary" },
  { key: "thermal", slug: "thermal-paste-internal-cleaning", icon: FlameIcon, tone: "bg-brand-accent-soft text-brand-accent" },
  { key: "keyboard", slug: "keyboard-replacement", icon: KeyboardIcon, tone: "bg-purple-soft text-purple" },
  { key: "storage", slug: "ssd-hdd-upgrades", icon: HardDriveIcon, tone: "bg-primary-soft text-primary" },
  { key: "ram", slug: "ram-upgrades", icon: MemoryStickIcon, tone: "bg-success-soft text-success" },
  { key: "software", slug: "os-software-troubleshooting", icon: MonitorCogIcon, tone: "bg-purple-soft text-purple" },
  { key: "data", slug: "data-recovery-enquiries", icon: DatabaseBackupIcon, tone: "bg-success-soft text-success" },
  { key: "macbook", slug: "macbook-repair", icon: LaptopIcon, tone: "bg-primary-soft text-primary" },
  { key: "adapters", slug: "laptop-adapters-chargers", icon: PlugZapIcon, tone: "bg-brand-accent-soft text-brand-accent" },
  { key: "refurbished", slug: "refurbished-laptops-accessories", icon: SparklesIcon, tone: "bg-success-soft text-success" },
] as const;

const LAB_SHOWCASE_IMAGES = [
  {
    src: "/images/service-motherboard-ic.jpg",
    titleKey: "homeV2.svc.power.name",
    href: "/services/chip-level-motherboard-repair",
  },
  {
    src: "/images/service-macbook-repair.jpg",
    titleKey: "homeV2.svc.macbook.name",
    href: "/services/macbook-repair",
  },
  {
    src: "/images/service-screen-display.jpg",
    titleKey: "homeV2.svc.screen.name",
    href: "/services/laptop-screen-replacement",
  },
  {
    src: "/images/service-ssd-ram-upgrade.jpg",
    titleKey: "homeV2.svc.storage.name",
    href: "/services/ssd-hdd-upgrades",
  },
] as const;

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  const [{ t }, profile, refurbished, reviewsData, websiteReviews] = await Promise.all([
    getServerTranslator(),
    loadPublicProfile(),
    loadPublicRefurbished(),
    loadPublicReviews(),
    loadCustomerReviews(),
  ]);

  const info = resolveBusinessInfo(profile);
  const bucket = clientEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? null;
  const ratingNumber =
    reviewsData.summary.average !== null ? `${reviewsData.summary.average.toFixed(1)} ★` : "4.9 ★";

  return (
    <>
      <LandingIntro />
      <FaqJsonLd faqs={HOME_FAQS} />

      {/* 1. HERO */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 right-[-10%] size-[38rem] rounded-full bg-[radial-gradient(circle,rgba(8,117,225,0.14),transparent_65%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[-10rem] left-[-8rem] size-[26rem] rounded-full bg-[radial-gradient(circle,rgba(244,119,33,0.06),transparent_70%)]"
        />
        <div className="animate-page-enter relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[1.03fr_0.97fr] lg:gap-12 lg:py-16">
          <div>
            <h1 className="text-[2.35rem] leading-[1.05] font-extrabold tracking-tight sm:text-6xl">
              <span className="block text-navy dark:text-foreground">{t("homeV2.title1")}</span>
              <span className="block bg-[linear-gradient(100deg,#0875e1_0%,#0756bd_60%,#4f46e5_100%)] bg-clip-text text-transparent">{t("homeV2.title2")}</span>
            </h1>
            <p className="mt-4 text-xl font-semibold text-navy-2 sm:text-2xl dark:text-foreground/90">
              {t("homeV2.tagline")}
            </p>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              {t("homeV2.desc")}
            </p>

            {/* Primary CTAs: Book a Repair, Track Repair, and WhatsApp Number right beside Track Repair */}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button
                asChild
                size="lg"
                className="press-effect h-12 rounded-full px-6 shadow-[0_10px_24px_-12px_rgb(8_117_225/0.8)]"
                data-testid="hero-book"
              >
                <Link href="/slot">
                  <CalendarCheck2Icon className="size-4" /> {t("homeV2.book")} <ArrowRightIcon className="size-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="press-effect h-12 rounded-full px-6"
              >
                <Link href="/track">
                  <SearchIcon className="size-4" /> {t("homeV2.track")}
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="press-effect h-12 rounded-full border-success/40 bg-success-soft/60 px-5 font-semibold text-success-soft-foreground hover:bg-success-soft dark:border-success/50 dark:text-success"
                data-testid="hero-whatsapp"
              >
                <a
                  href={waHref(
                    info.whatsappNumber,
                    "Hello Rajesh Laptop Repairs, I need assistance with my laptop.",
                  )}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircleIcon className="size-4 text-success" />
                  <span className="tabular-nums">{prettyPhone(info.whatsappNumber)}</span>
                </a>
              </Button>
            </div>

            {/* Trust Stats Row: Trusted 4.9★ Stars, Professional Service, Fast Service */}
            <ul className="mt-8 grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-3">
              <li className="liquid-card card-interactive flex items-center gap-3 rounded-2xl px-3.5 py-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
                  <StarIcon className="size-5 fill-amber-400 text-amber-500" aria-hidden="true" />
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="flex items-center gap-1.5 text-sm font-bold text-navy dark:text-foreground">
                    <span>{ratingNumber}</span>
                    <span className="inline-flex items-center gap-0.5 text-amber-400" aria-hidden="true">
                      <StarIcon className="size-3 fill-current" />
                      <StarIcon className="size-3 fill-current" />
                      <StarIcon className="size-3 fill-current" />
                      <StarIcon className="size-3 fill-current" />
                      <StarIcon className="size-3 fill-current" />
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate text-xs font-medium text-muted-foreground">
                    {t("homeV2.googleRating")}
                  </span>
                </span>
              </li>

              <li className="liquid-card card-interactive flex items-center gap-3 rounded-2xl px-3.5 py-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                  <ShieldCheckIcon className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-sm font-bold text-navy dark:text-foreground">
                    {t("homeV2.trustSupport")}
                  </span>
                  <span className="mt-0.5 block truncate text-xs font-medium text-muted-foreground">
                    {t("homeV2.trustSupportSub")}
                  </span>
                </span>
              </li>

              <li className="liquid-card card-interactive flex items-center gap-3 rounded-2xl px-3.5 py-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-accent-soft text-brand-accent">
                  <ZapIcon className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-sm font-bold text-navy dark:text-foreground">
                    {t("homeV2.trustFast")}
                  </span>
                  <span className="mt-0.5 block truncate text-xs font-medium text-muted-foreground">
                    {t("homeV2.trustFastSub")} · {t("homePage.statDaysSub")}
                  </span>
                </span>
              </li>
            </ul>
          </div>

          {/* First Hero Image: Professional Motherboard Chip-Level Repairs (flush, zero gaps) */}
          <div className="relative">
            <div
              aria-hidden="true"
              className="absolute inset-3 -z-0 rounded-[2rem] bg-[linear-gradient(135deg,rgba(8,117,225,0.22),rgba(244,119,33,0.16))] blur-2xl"
            />
            <div className="animate-float-soft group relative aspect-[4/3] w-full overflow-hidden rounded-[1.75rem] shadow-elevated ring-1 ring-border/70">
              {/* eslint-disable-next-line @next/next/no-img-element -- local static asset */}
              <img
                src="/images/service-motherboard-ic.jpg"
                alt="Professional chip-level laptop motherboard IC repair at Rajesh Laptop Repairs"
                fetchPriority="high"
                decoding="async"
                className="block size-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy/65 via-transparent to-transparent"
              />
              <div className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-2 rounded-xl bg-navy/85 px-3.5 py-2.5 text-white backdrop-blur-md">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-accent text-white">
                    <CpuIcon className="size-4" aria-hidden="true" />
                  </span>
                  <div className="leading-tight">
                    <p className="text-xs font-bold tracking-wide text-white">
                      {t("homeV2.svc.power.name")}
                    </p>
                    <p className="text-[11px] text-white/75">{t("homeV2.trustSupportSub")}</p>
                  </div>
                </div>
                <span className=" inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-1 text-[11px] font-bold text-amber-300 ring-1 ring-amber-400/30">
                  <StarIcon className="size-3 fill-amber-400 text-amber-400" aria-hidden="true" /> 4.9★
                </span>
              </div>
            </div>
            <Link
              href="#supported-brands"
              className="liquid-card card-interactive absolute -top-3 right-3 flex items-center gap-3 rounded-2xl px-3.5 py-2.5 shadow-lg sm:-top-4 sm:-right-4"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <WrenchIcon className="size-[18px]" aria-hidden="true" />
              </span>
              <span className="leading-tight">
                <span className="block text-sm font-semibold text-navy dark:text-foreground">
                  {t("homeV2.allBrands")}
                </span>
                <span className="block text-[11px] text-muted-foreground">
                  Dell · HP · Lenovo · ASUS · Acer · Apple
                </span>
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. SERVICES (All 17 Specialist Laptop Repair Services + Zero-Gap Visual Strip) */}
      <Section>
        <div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-primary">
                <span className="h-0.5 w-6 rounded bg-primary" aria-hidden="true" /> {t("homeV2.servicesEyebrow")}
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy sm:text-3xl dark:text-foreground">
                {t("homeV2.servicesTitle")}
              </h2>
            </div>
            <Link
              href="/services"
              className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:text-primary-hover"
            >
              {t("homeV2.viewAll")} <ArrowRightIcon className="size-4" />
            </Link>
          </div>

          {/* Seamless Zero-Gap 4-Image Specialist Repair Visual Strip */}
          <div className="mt-6 grid grid-cols-2 overflow-hidden rounded-2xl border border-border shadow-card lg:grid-cols-4">
            {LAB_SHOWCASE_IMAGES.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group relative aspect-[16/10] w-full overflow-hidden"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- local static asset */}
                <img
                  src={item.src}
                  alt={t(item.titleKey as never)}
                  loading="lazy"
                  decoding="async"
                  className="block size-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy/80 via-navy/20 to-transparent"
                />
                <span className="absolute inset-x-3 bottom-2.5 flex items-center justify-between text-xs font-semibold text-white">
                  <span className="truncate">{t(item.titleKey as never)}</span>
                  <ArrowRightIcon className="size-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>

          {/* Complete 17-Service Animated Grid */}
          <ul className="mt-6 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {HOME_SERVICES.map((svc, i) => (
              <li key={svc.key} className="animate-card-enter" style={{ animationDelay: `${i * 30}ms` }}>
                <Link
                  href={`/services/${svc.slug}`}
                  className="liquid-card card-interactive group flex h-full items-start gap-3 rounded-2xl p-3.5"
                >
                  <span
                    className={`flex size-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-110 ${svc.tone}`}
                  >
                    <svc.icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-navy transition-colors group-hover:text-primary dark:text-foreground">
                      {t(`homeV2.svc.${svc.key}.name` as never)}
                    </span>
                    <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                      {t(`homeV2.svc.${svc.key}.desc` as never)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      {/* 3. WHY CHOOSE US (Zero-gap full-height image container) */}
      <Section tinted>
        <div className="grid items-stretch gap-8 lg:grid-cols-[0.92fr_1.08fr]">
          <div className="group relative min-h-[260px] overflow-hidden rounded-[1.5rem] shadow-card ring-1 ring-border">
            {/* eslint-disable-next-line @next/next/no-img-element -- local static asset */}
            <img
              src="/images/service-screen-display.jpg"
              alt="Technician replacing a laptop display panel on an anti-static workbench"
              loading="lazy"
              decoding="async"
              className="block size-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
            />
          </div>
          <div className="flex flex-col justify-center">
            <SectionHeading eyebrow={t("homeV2.whyEyebrow")} title={t("homeV2.whyTitle")} />
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {[
                { icon: CpuIcon, title: t("homePage.highlight1Title"), body: t("homePage.highlight1Body") },
                { icon: ShieldCheckIcon, title: t("homePage.highlight2Title"), body: t("homePage.highlight2Body") },
                { icon: SearchIcon, title: t("homePage.highlight3Title"), body: t("homePage.highlight3Body") },
                { icon: ClockIcon, title: t("homePage.highlight4Title"), body: t("homePage.highlight4Body") },
              ].map((item) => (
                <div key={item.title} className="liquid-card card-interactive rounded-2xl p-5">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <item.icon className="size-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-3 text-base font-semibold text-navy dark:text-foreground">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Section>

      {/* 4. SUPPORTED LAPTOP BRANDS */}
      <Section id="supported-brands">
        <SectionHeading
          align="center"
          eyebrow={t("homeHero.brandsEyebrow")}
          title={t("homeHero.brandsTitle")}
          description={t("homePage.brandsDesc")}
        />
        <div className="mt-8">
          <BrandsStrip />
        </div>
      </Section>

      {/* 5. LAPTOP REPAIR PROCESS */}
      <Section tinted>
        <SectionHeading
          eyebrow={t("homeHero.processEyebrow")}
          title={t("homeHero.processTitle")}
          description={t("homePage.processDesc")}
        />
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {PROCESS_STEP_KEYS.map((step, i) => (
            <li
              key={step.num}
              className="animate-card-enter card-interactive flex flex-col rounded-2xl border border-border bg-card p-5 shadow-xs"
              style={{ animationDelay: `${i * 45}ms` }}
            >
              <span className="font-mono text-xs font-bold tracking-wider text-brand-accent">{step.num}</span>
              <h3 className="mt-2 font-semibold text-foreground">{t(step.titleKey)}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{t(step.bodyKey)}</p>
            </li>
          ))}
        </ol>
      </Section>

      {/* 6. AUTHENTIC GOOGLE CUSTOMER REVIEWS */}
      <Section>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading
            eyebrow={t("homeHero.reviewsEyebrow")}
            title={t("homeHero.reviewsTitle")}
            description={t("homePage.reviewsDesc")}
          />
          <div className="flex flex-wrap items-center gap-3">
            {reviewsData.summary.average !== null ? (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-xl font-bold tabular-nums">{reviewsData.summary.average.toFixed(1)}</span>
                <Stars rating={Math.round(reviewsData.summary.average)} />
                <span className="text-xs text-muted-foreground">({reviewsData.summary.rated})</span>
              </div>
            ) : null}
            <Button asChild variant="outline" size="sm">
              <Link href="/reviews">
                {t("homePage.allReviews")} <ArrowRightIcon className="size-4" />
              </Link>
            </Button>
          </div>
        </div>
        <div className="mt-8">
          <LiveHomeReviewsSection
            initialGoogleReviews={reviewsData.reviews}
            initialWebsiteReviews={websiteReviews}
            mapUrl={info.mapUrl}
          />
        </div>
      </Section>

      {/* 7. REFURBISHED LAPTOPS & ACCESSORIES (Flush edge-to-edge image with zero padding gap) */}
      <Section tinted>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading
            eyebrow={t("homeHero.refurbishedEyebrow")}
            title={t("homeHero.refurbishedTitle")}
            description={t("homePage.refurbishedDesc")}
          />
          <Button asChild variant="outline">
            <Link href="/refurbished">
              {t("homePage.viewCatalogue")} <ArrowRightIcon className="size-4" />
            </Link>
          </Button>
        </div>
        <div className="mt-8">
          {refurbished.length > 0 ? (
            <RefurbishedGrid items={refurbished.slice(0, 6)} bucket={bucket} whatsapp={info.whatsappNumber} />
          ) : (
            <div className="grid items-stretch overflow-hidden rounded-2xl border border-border bg-card shadow-xs lg:grid-cols-[0.95fr_1.05fr]">
              <RefurbishedShowcaseImage
                src="/images/service-refurbished-laptops.jpg"
                alt="Quality-checked refurbished business laptops"
                className="h-full min-h-[260px] rounded-none border-0"
              />
              <div className="flex flex-col justify-center space-y-4 p-6 sm:p-8">
                <h3 className="text-xl font-semibold text-foreground">{t("homePage.refurbEmptyTitle")}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {t("homePage.refurbEmptyBody")}
                </p>
                <ul className="space-y-2 text-sm text-foreground">
                  <li className="flex items-center gap-2">
                    <CheckCircle2Icon className="size-4 text-primary" /> {t("homePage.refurbBullet1")}
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2Icon className="size-4 text-primary" /> {t("homePage.refurbBullet2")}
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2Icon className="size-4 text-primary" /> {t("homePage.refurbBullet3")}
                  </li>
                </ul>
                <div className="flex flex-wrap gap-2.5 pt-2">
                  <Button asChild>
                    <a
                      href={waHref(
                        info.whatsappNumber,
                        "Hello Rajesh Laptop Repairs, please share current refurbished laptop availability.",
                      )}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <MessageCircleIcon className="size-4" /> {t("homePage.enquireWhatsapp")}
                    </a>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href="/refurbished">{t("homePage.refurbishedPage")}</Link>
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </Section>

      {/* 8. ABOUT RAJESH LAPTOP REPAIRS (Zero-gap full-height lab image) */}
      <Section>
        <div className="grid items-stretch gap-8 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="flex flex-col justify-center space-y-4">
            <SectionHeading
              eyebrow={t("homeHero.aboutEyebrow")}
              title={t("homeHero.aboutTitle")}
              description={t("homePage.aboutDesc")}
            />
            <p className="text-sm leading-relaxed text-muted-foreground">{t("homePage.aboutP1")}</p>
            <p className="text-sm leading-relaxed text-muted-foreground">{t("homePage.aboutP2")}</p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button asChild variant="outline">
                <Link href="/about">
                  {t("homePage.moreAboutUs")} <ArrowRightIcon className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="ghost">
                <a href={info.youtubeUrl} target="_blank" rel="noreferrer">
                  {t("homePage.watchYoutube")} <ExternalLinkIcon className="size-4" />
                </a>
              </Button>
            </div>
          </div>
          <figure
            data-reveal
            className="group relative flex min-h-[260px] flex-col items-center justify-center overflow-hidden rounded-2xl bg-white p-4 shadow-card ring-1 ring-border sm:p-6"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-10 top-1/2 h-40 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(11,46,131,0.10),rgba(244,119,33,0.06)_50%,transparent_72%)] blur-2xl"
            />
            {/* eslint-disable-next-line @next/next/no-img-element -- local static brand asset */}
            <img
              src="/brand/logo.webp"
              width={960}
              height={640}
              alt="Rajesh Laptop Repairs — chip-level laptop repair, Karimnagar"
              loading="lazy"
              decoding="async"
              className="relative block h-auto w-full max-w-[560px] object-contain transition-transform duration-500 ease-out group-hover:scale-[1.03] motion-reduce:transform-none"
            />
            <figcaption className="relative mt-2 text-center text-sm font-medium text-slate-600">
              {t("intro.brandDesc")}
            </figcaption>
          </figure>
        </div>
      </Section>

      {/* 9. CUSTOMER FAQS */}
      <Section tinted>
        <div className="mx-auto max-w-3xl">
          <SectionHeading
            align="center"
            eyebrow={t("homeHero.faqEyebrow")}
            title={t("homeHero.faqTitle")}
            description={t("homePage.faqDesc")}
          />
          <div className="mt-8">
            <FaqAccordion items={HOME_FAQS} />
          </div>
        </div>
      </Section>

      {/* 10. SHOP LOCATION, CONTACT DETAILS & OPENING HOURS */}
      <Section>
        <SectionHeading
          eyebrow={t("homeHero.locationEyebrow")}
          title={t("homeHero.locationTitle")}
          description={t("homePage.locationDesc")}
        />
        <div className="mt-8">
          <VisitUs profile={profile} />
        </div>
      </Section>

      {/* CLOSING CTA */}
      <section className="relative overflow-hidden bg-[linear-gradient(112deg,#f47721_0%,#c25219_15%,#102447_44%,#183b70_74%,#0756bd_100%)] text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_55%_95%_at_0%_100%,rgba(244,119,33,0.48),transparent_70%)]"
        />
        <div className="relative mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-12 sm:px-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("homeV2.ctaTitle")}</h2>
            <p className="mt-2 text-sm text-white/75">{t("homePage.ctaBody")}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg" className="press-effect rounded-full px-6">
              <Link href="/slot">
                <LaptopIcon className="size-4" /> {t("homeV2.book")}
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="press-effect rounded-full border-white/30 bg-white/10 px-6 text-white hover:bg-white/20 hover:text-white"
            >
              <Link href="/contact">{t("homePage.sendEnquiry")}</Link>
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
