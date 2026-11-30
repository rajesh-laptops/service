import { PROBLEM_CATEGORIES } from "@lsc/constants";
import { ArrowRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { BrandsStrip } from "@/features/public/business";
import { CATEGORY_ICONS } from "@/features/public/categories";
import { PageHero, Section } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("site.nav.services") };
}

export default async function ServicesPage() {
  const { t } = await getServerTranslator();
  return (
    <>
      <PageHero eyebrow={t("site.nav.services")} title={t("services.pageTitle")} description={t("services.pageDescription")}>
        <Button asChild size="lg" className="mt-8"><Link href="/book-repair">{t("site.bookSlot")} <ArrowRightIcon /></Link></Button>
      </PageHero>
      <section className="mx-auto max-w-6xl px-4 pt-12 sm:px-6">
        <p className="mb-5 text-center text-sm font-medium text-muted-foreground">{t("home.brandsTitle")}</p>
        <BrandsStrip />
      </section>
      <Section>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PROBLEM_CATEGORIES.map((c) => {
            const Icon = CATEGORY_ICONS[c];
            return (
              <div key={c} className="flex gap-4 rounded-2xl border border-border bg-card p-5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><Icon className="size-5" /></span>
                <div>
                  <h2 className="font-semibold">{t(`categories.${c}`)}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{t(`services.blurbs.${c}`)}</p>
                </div>
              </div>
            );
          })}
        </div>
      </Section>
    </>
  );
}
