import {
  ArrowRightIcon,
  BatteryChargingIcon,
  CalendarCheck2Icon,
  CheckCircle2Icon,
  ClockIcon,
  CpuIcon,
  DatabaseBackupIcon,
  FanIcon,
  HardDriveIcon,
  KeyboardIcon,
  MonitorCogIcon,
  MonitorIcon,
  PlugZapIcon,
  StarIcon,
  ZapIcon,
  ExternalLinkIcon,
  LaptopIcon,
  MessageCircleIcon,
  SearchIcon,
  ShieldCheckIcon,
  WrenchIcon,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { resolveBusinessInfo, waHref } from "@/config/business";
import { HOME_FAQS } from "@/config/services-catalog";
import { BrandsStrip, RefurbishedGrid, VisitUs } from "@/features/public/business";
import { FaqAccordion } from "@/features/public/faq-accordion";
import { RefurbishedShowcaseImage } from "@/features/public/refurbished-hero-image";
import { GoogleReviewsNotice, ReviewsMarquee, Stars } from "@/features/public/reviews";
import { Section, SectionHeading } from "@/features/public/section";
import { FaqJsonLd } from "@/features/public/seo";
import { clientEnv } from "@/lib/env/client-env";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadPublicRefurbished, loadPublicReviews } from "@/lib/public/content";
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
  { key: "charging", slug: "charging-port-dc-jack-repair", icon: PlugZapIcon, tone: "bg-brand-accent-soft text-brand-accent" },
  { key: "screen", slug: "laptop-screen-replacement", icon: MonitorIcon, tone: "bg-primary-soft text-primary" },
  { key: "battery", slug: "battery-replacement", icon: BatteryChargingIcon, tone: "bg-success-soft text-success" },
  { key: "fan", slug: "cooling-fan-overheating-repair", icon: FanIcon, tone: "bg-primary-soft text-primary" },
  { key: "keyboard", slug: "keyboard-replacement", icon: KeyboardIcon, tone: "bg-purple-soft text-purple" },
  { key: "storage", slug: "ssd-hdd-upgrades", icon: HardDriveIcon, tone: "bg-primary-soft text-primary" },
  { key: "hinge", slug: "hinge-body-panel-repair", icon: WrenchIcon, tone: "bg-brand-accent-soft text-brand-accent" },
  { key: "data", slug: "data-recovery-enquiries", icon: DatabaseBackupIcon, tone: "bg-success-soft text-success" },
  { key: "software", slug: "os-software-troubleshooting", icon: MonitorCogIcon, tone: "bg-purple-soft text-purple" },
] as const;

export default async function HomePage() {
  const [{ t }, profile, refurbished, reviewsData] = await Promise.all([
    getServerTranslator(),
    loadPublicProfile(),
    loadPublicRefurbished(),
    loadPublicReviews(),
  ]);

  const info = resolveBusinessInfo(profile);
  const bucket = clientEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? null;

  return (
    <>
      <FaqJsonLd faqs={HOME_FAQS} />

      {/* 1. HERO */}
      <section className="relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute -top-32 right-[-10%] size-[38rem] rounded-full bg-[radial-gradient(circle,rgba(8,117,225,0.14),transparent_65%)]" />
        <div aria-hidden="true" className="pointer-events-none absolute bottom-[-10rem] left-[-8rem] size-[26rem] rounded-full bg-[radial-gradient(circle,rgba(244,119,33,0.10),transparent_65%)]" />
        <div className="animate-page-enter relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[1.02fr_0.98fr] lg:gap-12 lg:py-16">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-border bg-card/80 px-3 py-1 text-xs font-medium text-navy shadow-xs dark:text-foreground">
              <span className="size-2 rounded-full bg-success" aria-hidden="true" /> {t("homeV2.badge")}
            </p>
            <h1 className="mt-5 text-[2.35rem] leading-[1.05] font-extrabold tracking-tight sm:text-6xl">
              <span className="block text-navy dark:text-foreground">{t("homeV2.title1")}</span>
              <span className="block text-brand-accent">{t("homeV2.title2")}</span>
            </h1>
            <p className="mt-4 text-xl font-semibold text-navy-2 sm:text-2xl dark:text-foreground/90">{t("homeV2.tagline")}</p>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">{t("homeV2.desc")}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild size="lg" variant="accent" className="press-effect h-12 rounded-full px-6" data-testid="hero-book">
                <Link href="/slot"><CalendarCheck2Icon className="size-4" /> {t("homeV2.book")} <ArrowRightIcon className="size-4" /></Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="press-effect h-12 rounded-full px-6">
                <Link href="/track"><SearchIcon className="size-4" /> {t("homeV2.track")}</Link>
              </Button>
            </div>
            <ul className="mt-8 grid max-w-xl grid-cols-1 gap-3 min-[420px]:grid-cols-3">
              <li className="flex items-center gap-2.5">
                <StarIcon className="size-5 shrink-0 fill-brand-accent text-brand-accent" aria-hidden="true" />
                <span className="leading-tight">
                  <span className="block text-sm font-semibold text-navy dark:text-foreground">{reviewsData.summary.average !== null ? `${reviewsData.summary.average.toFixed(1)}/5` : t("homeV2.googleReviews")}</span>
                  <span className="block text-xs text-muted-foreground">{t("homeV2.googleRating")}</span>
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <ShieldCheckIcon className="size-5 shrink-0 text-primary" aria-hidden="true" />
                <span className="leading-tight">
                  <span className="block text-sm font-semibold text-navy dark:text-foreground">{t("homeV2.trustSupport")}</span>
                  <span className="block text-xs text-muted-foreground">{t("homeV2.trustSupportSub")}</span>
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <ZapIcon className="size-5 shrink-0 text-primary" aria-hidden="true" />
                <span className="leading-tight">
                  <span className="block text-sm font-semibold text-navy dark:text-foreground">{t("homeV2.trustFast")}</span>
                  <span className="block text-xs text-muted-foreground">{t("homePage.statDaysTitle")}, {t("homePage.statDaysSub")}</span>
                </span>
              </li>
            </ul>
          </div>

          <div className="relative">
            <div aria-hidden="true" className="absolute inset-4 -z-0 rounded-[2rem] bg-[linear-gradient(135deg,rgba(8,117,225,0.18),rgba(244,119,33,0.14))] blur-2xl" />
            <div className="animate-float-soft relative overflow-hidden rounded-[1.75rem] border border-white/70 bg-card shadow-elevated dark:border-border">
              {/* eslint-disable-next-line @next/next/no-img-element -- local static asset */}
              <img src="/images/service-refurbished-laptops.jpg" alt="Laptops serviced and ready on a clean workbench" fetchPriority="high" decoding="async" className="aspect-[4/3] w-full object-cover" />
            </div>
            <div className="liquid-card absolute -top-3 right-3 flex items-center gap-3 rounded-2xl px-3.5 py-2.5 sm:-top-4 sm:-right-4">
              <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary"><WrenchIcon className="size-[18px]" aria-hidden="true" /></span>
              <span className="leading-tight">
                <span className="block text-sm font-semibold text-navy dark:text-foreground">{t("homeV2.allBrands")}</span>
                <span className="block text-[11px] text-muted-foreground">Dell · HP · Lenovo · ASUS · Acer · Apple</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. SERVICES */}
      <Section>
        <div>
          <div>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="flex items-center gap-2 text-sm font-semibold text-primary"><span className="h-0.5 w-6 rounded bg-primary" aria-hidden="true" /> {t("homeV2.servicesEyebrow")}</p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy sm:text-3xl dark:text-foreground">{t("homeV2.servicesTitle")}</h2>
              </div>
              <Link href="/services" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:text-primary-hover">
                {t("homeV2.viewAll")} <ArrowRightIcon className="size-4" />
              </Link>
            </div>
            <ul className="mt-6 grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
              {HOME_SERVICES.map((svc, i) => (
                <li key={svc.key} className="animate-card-enter" style={{ animationDelay: `${i * 35}ms` }}>
                  <Link href={`/services/${svc.slug}`} className="liquid-card card-interactive group flex h-full items-start gap-3 rounded-2xl p-3.5">
                    <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${svc.tone}`}><svc.icon className="size-5" aria-hidden="true" /></span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-navy group-hover:text-primary dark:text-foreground">{t(`homeV2.svc.${svc.key}.name` as never)}</span>
                      <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{t(`homeV2.svc.${svc.key}.desc` as never)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      {/* 3. WHY CHOOSE US */}
      <Section tinted>
        <div className="grid items-center gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="overflow-hidden rounded-[1.5rem] border border-border shadow-card">
            {/* eslint-disable-next-line @next/next/no-img-element -- local static asset */}
            <img src="/images/service-screen-display.jpg" alt="Technician replacing a laptop display panel on an anti-static workbench" loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover" />
          </div>
          <div>
            <SectionHeading eyebrow={t("homeV2.whyEyebrow")} title={t("homeV2.whyTitle")} />
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {[
            { icon: CpuIcon, title: t("homePage.highlight1Title"), body: t("homePage.highlight1Body") },
            { icon: ShieldCheckIcon, title: t("homePage.highlight2Title"), body: t("homePage.highlight2Body") },
            { icon: SearchIcon, title: t("homePage.highlight3Title"), body: t("homePage.highlight3Body") },
            { icon: ClockIcon, title: t("homePage.highlight4Title"), body: t("homePage.highlight4Body") },
          ].map((item) => (
            <div key={item.title} className="liquid-card card-interactive rounded-2xl p-5">
              <span className="flex size-10 items-center justify-center rounded-xl bg-primary-soft text-primary"><item.icon className="size-5" aria-hidden="true" /></span>
              <h3 className="mt-3 text-base font-semibold text-navy dark:text-foreground">{item.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
            </div>
          ))}
        </div>
          </div>
        </div>
      </Section>

      {/* 4. SUPPORTED LAPTOP BRANDS */}
      <Section>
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
          {PROCESS_STEP_KEYS.map((step) => (
            <li key={step.num} className="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-xs">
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
          {reviewsData.reviews.length > 0 ? (
            <ReviewsMarquee reviews={reviewsData.reviews} />
          ) : (
            <GoogleReviewsNotice mapUrl={info.mapUrl} />
          )}
        </div>
      </Section>

      {/* 7. REFURBISHED LAPTOPS & ACCESSORIES */}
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
            <div className="grid items-center gap-6 overflow-hidden rounded-2xl border border-border bg-card p-6 shadow-xs lg:grid-cols-[0.95fr_1.05fr]">
              <RefurbishedShowcaseImage
                src="/images/service-refurbished-laptops.jpg"
                alt="Quality-checked refurbished business laptops"
              />
              <div className="space-y-4">
                <h3 className="text-xl font-semibold text-foreground">{t("homePage.refurbEmptyTitle")}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {t("homePage.refurbEmptyBody")}
                </p>
                <ul className="space-y-2 text-sm text-foreground">
                  <li className="flex items-center gap-2"><CheckCircle2Icon className="size-4 text-primary" /> {t("homePage.refurbBullet1")}</li>
                  <li className="flex items-center gap-2"><CheckCircle2Icon className="size-4 text-primary" /> {t("homePage.refurbBullet2")}</li>
                  <li className="flex items-center gap-2"><CheckCircle2Icon className="size-4 text-primary" /> {t("homePage.refurbBullet3")}</li>
                </ul>
                <div className="flex flex-wrap gap-2.5 pt-2">
                  <Button asChild>
                    <a href={waHref(info.whatsappNumber, "Hello Rajesh Laptop Repairs, please share current refurbished laptop availability.")} target="_blank" rel="noreferrer">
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

      {/* 8. ABOUT RAJESH LAPTOP REPAIRS */}
      <Section>
        <div className="grid items-center gap-8 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="space-y-4">
            <SectionHeading
              eyebrow={t("homeHero.aboutEyebrow")}
              title={t("homeHero.aboutTitle")}
              description={t("homePage.aboutDesc")}
            />
            <p className="text-sm leading-relaxed text-muted-foreground">
              {t("homePage.aboutP1")}
            </p>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {t("homePage.aboutP2")}
            </p>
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
          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
            {/* eslint-disable-next-line @next/next/no-img-element -- local static generated asset */}
            <img
              src="/images/service-motherboard-ic.jpg"
              alt="Chip-level motherboard inspection"
              loading="lazy"
              decoding="async"
              className="aspect-[4/3] w-full object-cover"
            />
          </div>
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
      <section className="relative overflow-hidden bg-[linear-gradient(120deg,#102447_0%,#183b70_45%,#0756bd_100%)] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute -left-24 bottom-0 h-40 w-[34rem] -skew-x-12 bg-[linear-gradient(90deg,rgba(244,119,33,0.85),rgba(244,119,33,0))]" />
        <div className="relative mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-12 sm:px-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("homeV2.ctaTitle")}</h2>
            <p className="mt-2 text-sm text-white/75">{t("homePage.ctaBody")}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg" variant="accent" className="press-effect rounded-full px-6">
              <Link href="/slot"><LaptopIcon className="size-4" /> {t("homeV2.book")}</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="press-effect rounded-full border-white/30 bg-white/10 px-6 text-white hover:bg-white/20 hover:text-white">
              <Link href="/contact">{t("homePage.sendEnquiry")}</Link>
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
