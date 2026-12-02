import { ArrowRightIcon, CheckCircle2Icon, CpuIcon, MapPinIcon, ShieldCheckIcon, WrenchIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { BUSINESS_DEFAULTS, resolveBusinessInfo } from "@/config/business";
import { BrandsStrip, VisitUs } from "@/features/public/business";
import { PageHero, Section, SectionHeading } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadPublicProfile } from "@/lib/public/profile";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "About Rajesh Laptop Repairs — Karimnagar",
  description:
    "Learn about Rajesh Laptop Repairs in Mukarampura, Karimnagar: specialist laptop servicing, chip-level motherboard diagnostics, multi-brand repairs, and transparent customer service.",
};

export default async function AboutPage() {
  const [{ t }, profile] = await Promise.all([getServerTranslator(), loadPublicProfile()]);
  const info = resolveBusinessInfo(profile);

  return (
    <>
      <PageHero
        eyebrow={t("aboutPage.eyebrow")}
        title={t("aboutPage.title")}
        description={t("aboutPage.description")}
      />

      <Section>
        <div className="grid items-center gap-8 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="space-y-4">
            <h2 className="text-2xl font-bold tracking-tight text-foreground">{t("aboutPage.storyHeading")}</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {t("aboutPage.storyP1", { name: info.businessName })}
            </p>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {t("aboutPage.storyP2")}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button asChild variant="accent">
                <Link href="/book-repair">
                  {t("aboutPage.bookSlot")} <ArrowRightIcon className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/services">{t("aboutPage.exploreServices")}</Link>
              </Button>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
            {/* eslint-disable-next-line @next/next/no-img-element -- local static generated asset */}
            <img
              src="/images/hero-chip-level-lab.jpg"
              alt="Illustrative technical view of a chip-level laptop repair bench"
              loading="lazy"
              decoding="async"
              className="aspect-[16/10] w-full object-cover"
            />
            <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
              {t("aboutPage.benchCaption")}
            </p>
          </div>
        </div>
      </Section>

      <Section tinted>
        <SectionHeading eyebrow={t("aboutPage.principlesEyebrow")} title={t("aboutPage.principlesTitle")} />
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: CpuIcon, title: t("aboutPage.p1Title"), body: t("aboutPage.p1Body") },
            { icon: ShieldCheckIcon, title: t("aboutPage.p2Title"), body: t("aboutPage.p2Body") },
            { icon: WrenchIcon, title: t("aboutPage.p3Title"), body: t("aboutPage.p3Body") },
            { icon: MapPinIcon, title: t("aboutPage.p4Title"), body: t("aboutPage.p4Body", { hours: BUSINESS_DEFAULTS.hoursLabel }) },
          ].map((v) => (
            <div key={v.title} className="rounded-2xl border border-border bg-card p-5 shadow-xs">
              <v.icon className="size-5 text-primary" />
              <h3 className="mt-3 font-semibold text-foreground">{v.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{v.body}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section>
        <SectionHeading
          align="center"
          eyebrow={t("aboutPage.brandsEyebrow")}
          title={t("aboutPage.brandsTitle")}
          description={t("aboutPage.brandsDesc")}
        />
        <div className="mt-8">
          <BrandsStrip />
        </div>
        <div className="mt-8 rounded-2xl border border-border bg-muted/40 p-5 text-sm text-muted-foreground">
          <p className="flex items-start gap-2">
            <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>{t("aboutPage.independentNote")}</span>
          </p>
        </div>
      </Section>

      <Section tinted>
        <SectionHeading eyebrow={t("aboutPage.visitEyebrow")} title={t("aboutPage.visitTitle")} />
        <div className="mt-8">
          <VisitUs profile={profile} />
        </div>
      </Section>
    </>
  );
}
