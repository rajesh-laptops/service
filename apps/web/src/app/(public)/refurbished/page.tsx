import { CheckCircle2Icon, MessageCircleIcon, PhoneIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { prettyPhone, resolveBusinessInfo, telHref, waHref } from "@/config/business";
import { RefurbishedGrid } from "@/features/public/business";
import { RefurbishedShowcaseImage } from "@/features/public/refurbished-hero-image";
import { PageHero, Section, SectionHeading } from "@/features/public/section";
import { FIREBASE_WEB_DEFAULTS } from "@/config/firebase-web";
import { clientEnv } from "@/lib/env/client-env";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadPublicRefurbished } from "@/lib/public/content";
import { loadPublicProfile } from "@/lib/public/profile";

export const revalidate = 60;

export const metadata: Metadata = {
  alternates: { canonical: "/refurbished" },
  title: "Refurbished Laptops & Accessories in Karimnagar",
  description:
    "Quality-checked refurbished laptops, original-spec laptop chargers, SSD/RAM upgrades, and accessories at Rajesh Laptop Repairs, Karimnagar.",
};

export default async function RefurbishedPage() {
  const [{ t }, profile, items] = await Promise.all([
    getServerTranslator(),
    loadPublicProfile(),
    loadPublicRefurbished(),
  ]);
  const info = resolveBusinessInfo(profile);
  const bucket = clientEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? FIREBASE_WEB_DEFAULTS.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;

  return (
    <>
      <PageHero
        eyebrow={t("publicRefurbished.eyebrow")}
        title={t("publicRefurbished.title")}
        description={t("publicRefurbished.description")}
      >
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild size="lg">
            <a
              href={waHref(info.whatsappNumber, "Hello Rajesh Laptop Repairs, please share current refurbished laptop and charger stock.")}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircleIcon className="size-4" /> {t("publicRefurbished.enquireWhatsapp")}
            </a>
          </Button>
          <Button asChild size="lg" variant="outline">
            <a href={telHref(info.primaryPhone)}>
              <PhoneIcon className="size-4" /> {t("publicRefurbished.callPrefix")} {prettyPhone(info.primaryPhone)}
            </a>
          </Button>
        </div>
      </PageHero>

      <Section>
        <div className="grid grid-cols-1 items-stretch overflow-hidden rounded-2xl border border-border bg-card shadow-xs lg:grid-cols-[0.95fr_1.05fr]">
          <RefurbishedShowcaseImage
            src="/images/service-refurbished-laptops.jpg"
            alt="Quality-checked refurbished business laptops"
            className="h-full min-h-[260px] rounded-none border-0"
          />
          <div className="flex flex-col justify-center space-y-4 p-6 sm:p-8">
            <h2 className="text-xl font-semibold text-foreground">{t("publicRefurbished.showcaseTitle")}</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">{t("publicRefurbished.showcaseBody")}</p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Button asChild>
                <a
                  href={waHref(info.whatsappNumber, "Hello Rajesh Laptop Repairs, what refurbished laptops are currently available?")}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircleIcon className="size-4" /> {t("publicRefurbished.checkStock")}
                </a>
              </Button>
              <Button asChild variant="outline">
                <Link href="/contact">{t("publicRefurbished.visitShop")}</Link>
              </Button>
            </div>
          </div>
        </div>

        {items.length > 0 ? (
          <div className="mt-10">
            <RefurbishedGrid items={items} bucket={bucket} whatsapp={info.whatsappNumber} />
          </div>
        ) : null}
      </Section>

      <Section tinted>
        <SectionHeading
          eyebrow={t("publicRefurbished.standardEyebrow")}
          title={t("publicRefurbished.standardTitle")}
        />
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="flex items-start gap-2.5 rounded-xl border border-border bg-card p-4 text-sm text-foreground shadow-xs">
              <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>{t(`publicRefurbished.checks.${idx}` as never)}</span>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
