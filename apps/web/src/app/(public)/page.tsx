import {
  ArrowRightIcon,
  CheckCircle2Icon,
  ClockIcon,
  CpuIcon,
  ExternalLinkIcon,
  LaptopIcon,
  MapPinIcon,
  MessageCircleIcon,
  PhoneIcon,
  SearchIcon,
  ShieldCheckIcon,
  WrenchIcon,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { BUSINESS_DEFAULTS, prettyPhone, resolveBusinessInfo, telHref, waHref } from "@/config/business";
import { HOME_FAQS, SERVICE_GROUPS, SERVICES_CATALOG } from "@/config/services-catalog";
import { BrandsStrip, RefurbishedGrid, VisitUs } from "@/features/public/business";
import { FaqAccordion } from "@/features/public/faq-accordion";
import { RefurbishedShowcaseImage } from "@/features/public/refurbished-hero-image";
import { GoogleReviewsNotice, ReviewsMarquee, Stars } from "@/features/public/reviews";
import { Section, SectionHeading } from "@/features/public/section";
import { FaqJsonLd } from "@/features/public/seo";
import { QuickTrack } from "@/features/public/track";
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

const FEATURED_SLUGS = [
  "chip-level-motherboard-repair",
  "laptop-screen-replacement",
  "ssd-hdd-upgrades",
  "macbook-repair",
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
  const featuredServices = FEATURED_SLUGS.map((slug) => SERVICES_CATALOG.find((s) => s.slug === slug)!).filter(Boolean);

  return (
    <>
      <FaqJsonLd faqs={HOME_FAQS} />

      {/* 1. HERO SECTION */}
      <section className="relative overflow-hidden border-b border-border bg-gradient-to-b from-slate-50 via-background to-background dark:from-[#0f172a] dark:via-background dark:to-background">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[440px] bg-[radial-gradient(60rem_28rem_at_75%_-10%,rgba(37,99,235,0.12),transparent_65%)] dark:bg-[radial-gradient(60rem_28rem_at_75%_-10%,rgba(59,130,246,0.18),transparent_65%)]"
        />
        <div className="relative mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:py-20">
          <div className="grid items-center gap-10 lg:grid-cols-[1.08fr_0.92fr] lg:gap-12">
            <div>
              <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-primary uppercase">
                <MapPinIcon className="size-3.5" /> {t("homeHero.locationLine")}
              </p>
              <h1 className="mt-4 text-3xl font-bold tracking-tight text-foreground sm:text-5xl sm:leading-[1.08]">
                {t("homeHero.headline")}
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                {t("homeHero.intro")}
              </p>

              {/* Primary & Direct Contact Actions */}
              <div className="mt-7 flex flex-wrap gap-3">
                <Button asChild size="lg" className="h-11 px-6" data-testid="hero-book">
                  <Link href="/book-repair">
                    {t("homeHero.bookRepair")} <ArrowRightIcon className="size-4" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="h-11">
                  <a href={telHref(info.primaryPhone)}>
                    <PhoneIcon className="size-4" /> {t("homeHero.callPrefix")} {prettyPhone(info.primaryPhone)}
                  </a>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="h-11 border-emerald-600/40 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
                >
                  <a href={waHref(info.whatsappNumber, "Hello Rajesh Laptop Repairs, I would like to enquire about a laptop repair.")} target="_blank" rel="noreferrer">
                    <MessageCircleIcon className="size-4" /> {t("homeHero.whatsapp")}
                  </a>
                </Button>
                <Button asChild size="lg" variant="ghost" className="h-11">
                  <Link href="/track">
                    <SearchIcon className="size-4" /> {t("homeHero.trackRepair")}
                  </Link>
                </Button>
              </div>

              {/* Quick Repair Tracking Bar */}
              <div className="mt-8 rounded-2xl border border-border bg-card p-4 shadow-xs">
                <p className="mb-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {t("homeHero.quickTrackLabel")}
                </p>
                <QuickTrack />
              </div>
            </div>

            {/* Framed Editorial Hardware Visual */}
            <div className="relative">
              <div className="overflow-hidden rounded-2xl border border-border bg-slate-950 shadow-xl shadow-slate-900/10">
                {/* eslint-disable-next-line @next/next/no-img-element -- local static generated asset */}
                <img
                  src="/images/hero-chip-level-lab.jpg"
                  alt="Illustrative technical view of a chip-level laptop motherboard diagnostic and micro-soldering workstation"
                  fetchPriority="high"
                  decoding="async"
                  className="aspect-[16/10] w-full object-cover"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0b1220] px-4 py-3 text-xs text-slate-300">
                  <span>{t("homePage.heroCaption")}</span>
                  <span className="text-slate-400">{t("homePage.heroImageNote")}</span>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2.5 text-center sm:text-left">
                <div className="rounded-xl border border-border bg-card px-3.5 py-3">
                  <p className="text-xs font-semibold text-foreground">{t("homePage.statDaysTitle")}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{t("homePage.statDaysSub")}</p>
                </div>
                <div className="rounded-xl border border-border bg-card px-3.5 py-3">
                  <p className="text-xs font-semibold text-foreground">{t("homePage.statBrandsTitle")}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{t("homePage.statBrandsSub")}</p>
                </div>
                <div className="rounded-xl border border-border bg-card px-3.5 py-3">
                  <p className="text-xs font-semibold text-foreground">{t("homePage.statNoAccountTitle")}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{t("homePage.statNoAccountSub")}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. TRUST & SERVICE HIGHLIGHTS */}
      <Section className="py-12 sm:py-16">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: CpuIcon,
              title: t("homePage.highlight1Title"),
              body: t("homePage.highlight1Body"),
            },
            {
              icon: ShieldCheckIcon,
              title: t("homePage.highlight2Title"),
              body: t("homePage.highlight2Body"),
            },
            {
              icon: WrenchIcon,
              title: t("homePage.highlight3Title"),
              body: t("homePage.highlight3Body"),
            },
            {
              icon: ClockIcon,
              title: t("homePage.highlight4Title"),
              body: t("homePage.highlight4Body"),
            },
          ].map((item) => (
            <div key={item.title} className="rounded-2xl border border-border bg-card p-5 shadow-xs">
              <item.icon className="size-5 text-primary" aria-hidden="true" />
              <h2 className="mt-3 text-base font-semibold text-foreground">{item.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* 3. COMPLETE REPAIR SERVICES (ALL 17 SERVICES) */}
      <Section tinted>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading
            eyebrow={t("homeHero.servicesEyebrow")}
            title={t("homeHero.servicesTitle")}
            description={t("homePage.servicesDesc")}
          />
          <Button asChild variant="outline">
            <Link href="/services">
              {t("homeHero.exploreAllServices")} <ArrowRightIcon className="size-4" />
            </Link>
          </Button>
        </div>

        {/* 4 Highlighted Visual Service Cards */}
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {featuredServices.map((svc) => (
            <Link
              key={svc.slug}
              href={`/services/${svc.slug}`}
              className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
            >
              <div className="aspect-[4/3] overflow-hidden bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element -- local static generated asset */}
                <img
                  src={svc.image}
                  alt={svc.imageAlt}
                  loading="lazy"
                  decoding="async"
                  className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </div>
              <div className="flex flex-1 flex-col p-4">
                <p className="text-[11px] font-semibold tracking-wide text-primary uppercase">{svc.group}</p>
                <h3 className="mt-1 font-semibold text-foreground group-hover:text-primary">{svc.title}</h3>
                <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{svc.summary}</p>
                <span className="mt-auto inline-flex items-center gap-1 pt-3 text-xs font-semibold text-primary">
                  {t("homePage.viewDetails")} <ArrowRightIcon className="size-3.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>

        {/* Full 17-Service Grouped Directory */}
        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {SERVICE_GROUPS.map((group) => {
            const list = SERVICES_CATALOG.filter((s) => s.group === group);
            return (
              <div key={group} className="rounded-2xl border border-border bg-card p-5 shadow-xs">
                <h3 className="border-b border-border pb-3 text-sm font-semibold tracking-wide text-foreground uppercase">{group}</h3>
                <ul className="mt-3 divide-y divide-border/70">
                  {list.map((svc) => (
                    <li key={svc.slug}>
                      <Link
                        href={`/services/${svc.slug}`}
                        className="group flex items-center justify-between gap-3 py-2.5 text-sm transition-colors hover:text-primary"
                      >
                        <div>
                          <p className="font-medium text-foreground group-hover:text-primary">{svc.title}</p>
                          <p className="line-clamp-1 text-xs text-muted-foreground">{svc.summary}</p>
                        </div>
                        <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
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
              <span className="font-mono text-xs font-bold tracking-wider text-primary">{step.num}</span>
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
                alt="Illustrative view of quality-checked refurbished business laptops"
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
              alt="Illustrative technical photo of chip-level motherboard inspection"
              loading="lazy"
              decoding="async"
              className="aspect-[4/3] w-full object-cover"
            />
            <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
              {t("homePage.aboutImageCaption")}
            </p>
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

      {/* 11. ONLINE ENQUIRY & BOOKING CTA */}
      <section className="border-t border-slate-800 bg-[#0b1220] text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-14 sm:px-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-blue-400 uppercase">{BUSINESS_DEFAULTS.name} · Karimnagar</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              {t("homePage.ctaHeading")}
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              {t("homePage.ctaBody")}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg" className="bg-primary text-white hover:bg-primary-hover">
              <Link href="/book-repair">
                <LaptopIcon className="size-4" /> {t("homePage.bookRepairSlot")}
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="border-white/20 bg-white/5 text-white hover:bg-white/10 hover:text-white">
              <Link href="/contact">{t("homePage.sendEnquiry")}</Link>
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
