import { ArrowRightIcon, MessageCircleIcon, PhoneIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { resolveBusinessInfo, telHref, waHref } from "@/config/business";
import { SERVICE_GROUPS, SERVICES_CATALOG } from "@/config/services-catalog";
import { BrandsStrip } from "@/features/public/business";
import { PageHero, Section, SectionHeading } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadPublicProfile } from "@/lib/public/profile";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/services" },
  title: "Laptop Repair Services in Karimnagar",
  description:
    "Explore all 17 laptop repair services at Rajesh Laptop Repairs, Karimnagar: chip-level motherboard repair, no-power diagnosis, screens, batteries, hinges, fans, keyboards, SSD/RAM upgrades, and MacBook repair.",
};

export default async function ServicesPage() {
  const [{ t }, profile] = await Promise.all([getServerTranslator(), loadPublicProfile()]);
  const info = resolveBusinessInfo(profile);

  return (
    <>
      <PageHero
        eyebrow={t("servicesPage.eyebrow")}
        title={t("servicesPage.title")}
        description={t("servicesPage.description")}
      >
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild variant="accent" size="lg">
            <Link href="/slot">
              {t("servicesPage.bookSlot")} <ArrowRightIcon className="size-4" />
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <a href={telHref(info.primaryPhone)}>
              <PhoneIcon className="size-4" /> {t("servicesPage.callDesk")}
            </a>
          </Button>
          <Button asChild size="lg" variant="outline" className="border-success/35 text-success hover:bg-success-soft hover:text-success">
            <a href={waHref(info.whatsappNumber, "Hello Rajesh Laptop Repairs, I need help with a laptop issue.")} target="_blank" rel="noreferrer">
              <MessageCircleIcon className="size-4" /> {t("servicesPage.whatsappEnquiry")}
            </a>
          </Button>
        </div>
      </PageHero>

      {SERVICE_GROUPS.map((group, groupIdx) => {
        const items = SERVICES_CATALOG.filter((s) => s.group === group);
        return (
          <Section key={group} tinted={groupIdx % 2 === 1}>
            <SectionHeading eyebrow={t("servicesPage.categoryPrefix", { num: `0${groupIdx + 1}` })} title={group} />
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((svc) => (
                <article
                  key={svc.slug}
                  className="card-interactive group flex flex-col overflow-hidden rounded-2xl border border-border bg-card hover:border-primary/40"
                >
                  <Link href={`/services/${svc.slug}`} className="block aspect-[4/3] overflow-hidden bg-muted">
                    {/* eslint-disable-next-line @next/next/no-img-element -- local static generated asset */}
                    <img
                      src={svc.image}
                      alt={svc.imageAlt}
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </Link>
                  <div className="flex flex-1 flex-col p-5">
                    <h3 className="text-lg font-semibold text-foreground">
                      <Link href={`/services/${svc.slug}`} className="hover:text-primary">
                        {svc.title}
                      </Link>
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{svc.summary}</p>
                    <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
                      {svc.symptoms.slice(0, 2).map((sym) => (
                        <li key={sym} className="truncate">• {sym}</li>
                      ))}
                    </ul>
                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4">
                      <Link
                        href={`/services/${svc.slug}`}
                        className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
                      >
                        {t("servicesPage.viewDetails")} <ArrowRightIcon className="size-4" />
                      </Link>
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/slot?category=${svc.bookingCategory}`}>{t("servicesPage.bookNow")}</Link>
                      </Button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </Section>
        );
      })}

      <Section>
        <SectionHeading
          align="center"
          eyebrow={t("servicesPage.brandsEyebrow")}
          title={t("servicesPage.brandsTitle")}
          description={t("servicesPage.brandsDesc")}
        />
        <div className="mt-8">
          <BrandsStrip />
        </div>
      </Section>
    </>
  );
}
