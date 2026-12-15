import { ArrowLeftIcon, MessageCircleIcon, PhoneIcon, ShieldCheckIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { prettyPhone, resolveBusinessInfo, telHref, waHref } from "@/config/business";
import { RefurbishedGallery, RefurbishedPrice } from "@/features/public/business";
import { refurbishedImageUrl } from "@/lib/public/image-url";
import { Section } from "@/features/public/section";
import { FIREBASE_WEB_DEFAULTS } from "@/config/firebase-web";
import { clientEnv } from "@/lib/env/client-env";
import { getServerTranslator } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";
import { loadPublicRefurbishedById } from "@/lib/public/content";
import { loadPublicProfile } from "@/lib/public/profile";

export const revalidate = 60;

const load = loadPublicRefurbishedById;
const bucket = () => clientEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? FIREBASE_WEB_DEFAULTS.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const l = await load(id);
  if (!l) return { title: "Refurbished laptop", robots: { index: false } };
  const image = refurbishedImageUrl(bucket(), l.images[0]);
  const specs = [l.processor, l.ramGb ? `${l.ramGb} GB RAM` : null, l.storage].filter(Boolean).join(", ");
  return {
    title: `${l.title} — Refurbished ${l.brand} laptop in Karimnagar`,
    description: `${l.brand} ${l.model}${specs ? ` (${specs})` : ""}. Quality-checked${l.warrantyMonths ? `, ${l.warrantyMonths}-month warranty` : ""}. Rajesh Laptop Repairs, Karimnagar.`,
    alternates: { canonical: `/refurbished/${l.id}` },
    openGraph: image ? { images: [image] } : undefined,
  };
}

export default async function RefurbishedDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ t }, profile, l] = await Promise.all([getServerTranslator(), loadPublicProfile(), load(id)]);
  if (!l) notFound();
  const info = resolveBusinessInfo(profile);
  const images = l.images.map((x) => refurbishedImageUrl(bucket(), x)).filter((x): x is string => !!x);
  const finalPaise = l.pricePaise - (l.discountPaise > 0 && l.discountPaise < l.pricePaise ? l.discountPaise : 0);
  const rows: [string, string | null][] = [
    [t("fields.brand"), l.brand],
    [t("fields.model"), l.model],
    [t("refurbished.processor"), l.processor],
    [t("refurbished.ram"), l.ramGb ? `${l.ramGb} GB` : null],
    [t("refurbished.storage"), l.storage],
    [t("refurbished.display"), l.display],
    ["Graphics", l.graphics ?? null],
    ["Battery", l.batteryCondition ?? null],
    [t("refurbished.grade"), t(`refurbished.grades.${l.grade}` as TranslationKey)],
    [t("refurbished.warrantyMonths"), l.warrantyMonths ? `${l.warrantyMonths} months` : t("refurbished.noWarranty")],
  ];
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: l.title,
    brand: { "@type": "Brand", name: l.brand },
    model: l.model,
    itemCondition: "https://schema.org/RefurbishedCondition",
    image: images,
    offers: { "@type": "Offer", priceCurrency: "INR", price: (finalPaise / 100).toFixed(2), availability: "https://schema.org/InStock", seller: { "@type": "LocalBusiness", name: info.businessName } },
  };
  return (
    <Section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Link href="/refurbished" className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> {t("publicRefurbished.title")}
      </Link>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.1fr_1fr]" data-testid="refurb-details">
        <RefurbishedGallery images={images} title={l.title} />
        <div className="space-y-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-primary">{l.brand} · {l.model} · {t(`refurbished.grades.${l.grade}` as TranslationKey)}</p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success" data-testid="refurb-availability">
                <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
                {t(`refurbished.statuses.${l.status}` as TranslationKey)}
              </span>
            </div>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">{l.title}</h1>
          </div>
          <RefurbishedPrice pricePaise={l.pricePaise} discountPaise={l.discountPaise} size="lg" />
          <p className="flex items-center gap-1.5 text-sm font-medium text-success">
            <ShieldCheckIcon className="size-4" />{" "}
            {l.warrantyMonths > 0 ? t("refurbished.warrantyBadge", { months: l.warrantyMonths }) : t("refurbished.noWarranty")}
          </p>
          <dl className="divide-y divide-border rounded-xl border border-border bg-card text-sm">
            {rows.filter(([, v]) => !!v).map(([k, v]) => (
              <div key={k} className="grid grid-cols-[9rem_1fr] gap-3 px-4 py-2.5">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          {l.description ? (
            <div className="mt-5">
              <h2 className="text-sm font-semibold">About this laptop</h2>
              <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{l.description}</p>
            </div>
          ) : null}
          {l.conditionNotes ? (
            <div>
              <h2 className="text-sm font-semibold">{t("refurbished.conditionNotes")}</h2>
              <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{l.conditionNotes}</p>
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button asChild size="lg" className="bg-success text-success-foreground hover:bg-success/90">
              <a href={waHref(info.whatsappNumber, t("refurbished.enquiry", { title: l.title }))} target="_blank" rel="noreferrer"><MessageCircleIcon className="size-4" /> {t("refurbished.enquireWhatsapp")}</a>
            </Button>
            <Button asChild size="lg" variant="outline">
              <a href={telHref(info.primaryPhone)}><PhoneIcon className="size-4" /> {prettyPhone(info.primaryPhone)}</a>
            </Button>
          </div>
        </div>
      </div>
    </Section>
  );
}
