import type { Metadata } from "next";
import { ArrowLeftIcon, BadgeCheckIcon, MapPinIcon, ShieldCheckIcon, StoreIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Section } from "@/features/public/section";
import { BreadcrumbJsonLd } from "@/features/public/seo";
import { ProductCard, PublicPrice, categoryPath } from "@/features/sales/public";
import { ContactDealerButtons, EnquiryForm, ProductGallery, ViewTracker } from "@/features/sales/public-client";
import { clientEnv } from "@/lib/env/client-env";
import { getServerTranslator } from "@/lib/i18n/server";
import type { TFunction, TranslationKey } from "@/lib/i18n/types";
import { loadLaptop, publicImageUrl } from "@/lib/public/laptops";
import type { PublicProduct } from "@lsc/shared-types";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await loadLaptop(slug).catch(() => null);
  if (!data) return { title: "Laptop not found", robots: { index: false } };
  const p = data.product;
  const bucket = clientEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? null;
  const image = publicImageUrl(bucket, p.images[0]);
  return {
    title: `${p.title} — ${p.dealer.businessName}`,
    description: p.shortDescription,
    alternates: { canonical: `/laptops/${p.slug}` },
    robots: p.availability === "available" ? undefined : { index: false },
    openGraph: { title: p.title, description: p.shortDescription, images: image ? [{ url: image, alt: p.title }] : undefined },
  };
}

function specList(p: PublicProduct, t: TFunction) {
  const s = p.specifications;
  const rows: [TranslationKey, string | number | null][] = [
    ["sales.form.processorBrand", s.processorBrand],
    ["sales.form.processorModel", s.processorModel],
    ["sales.form.processorGeneration", s.processorGeneration],
    ["sales.form.ramGb", s.ramGb ? `${s.ramGb} GB` : null],
    ["sales.form.ramType", s.ramType],
    ["sales.form.storageType", s.storageType ? t(`sales.storageType.${s.storageType}` as TranslationKey) : null],
    ["sales.form.storageGb", s.storageGb ? `${s.storageGb} GB` : null],
    ["sales.form.graphics", s.graphics],
    ["sales.form.graphicsMemoryGb", s.graphicsMemoryGb ? `${s.graphicsMemoryGb} GB` : null],
    ["sales.form.displaySizeInches", s.displaySizeInches ? `${s.displaySizeInches}"` : null],
    ["sales.form.displayResolution", s.displayResolution],
    ["sales.form.operatingSystem", s.operatingSystem],
    ["sales.form.batteryCondition", s.batteryCondition],
    ["sales.form.keyboardLayout", s.keyboardLayout],
    ["sales.form.colour", s.colour],
    ["sales.form.weightKg", s.weightKg ? `${s.weightKg} kg` : null],
  ];
  return rows.filter(([, v]) => v !== null && v !== "").map(([k, v]) => ({ label: t(k), value: String(v) }));
}

export default async function LaptopDetailPage({ params }: Props) {
  const { slug } = await params;
  const [{ t, locale }, data] = await Promise.all([getServerTranslator(), loadLaptop(slug)]);
  if (!data) notFound();
  const { product: p, related } = data;
  const bucket = clientEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? null;
  const images = p.images.map((path) => publicImageUrl(bucket, path)).filter((u): u is string => !!u);
  const available = p.availability === "available";
  const specs = specList(p, t);

  return (
    <>
      {available ? <ViewTracker productId={p.id} /> : null}
      <BreadcrumbJsonLd items={[{ name: "Home", path: "/" }, { name: "Laptops for sale", path: "/laptops" }, { name: p.title, path: `/laptops/${p.slug}` }]} />
      <section className="border-b border-border bg-muted/35">
        <div className="animate-page-enter mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <Link href="/laptops" className="inline-flex items-center gap-1 hover:text-foreground">
              <ArrowLeftIcon className="size-4" aria-hidden /> {t("sales.public.back")}
            </Link>
            <span aria-hidden>/</span>
            <Link href={categoryPath(p.category)} className="hover:text-foreground">
              {t(`sales.category.${p.category}` as TranslationKey)}
            </Link>
          </nav>

          <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[1.1fr_0.9fr]">
            <ProductGallery images={images} title={p.title} />

            <div className="space-y-5">
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2 text-xs font-semibold">
                  <span className="rounded-full bg-primary-soft px-2.5 py-1 text-primary-soft-foreground">{t(`sales.condition.${p.condition}` as TranslationKey)}</span>
                  <span className={available ? "rounded-full bg-success/10 px-2.5 py-1 text-success" : "rounded-full bg-muted px-2.5 py-1 text-muted-foreground"}>{t(`sales.availability.${p.availability}` as TranslationKey)}</span>
                </div>
                <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">{p.title}</h1>
                <p className="text-muted-foreground">
                  {t(`sales.brand.${p.brand}` as TranslationKey)} · {p.model}
                </p>
              </div>
              <PublicPrice p={p} t={t} locale={locale} large />
              {p.offerDescription ? <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm font-medium text-foreground">{p.offerDescription}</p> : null}
              <p className="text-sm leading-relaxed">{p.shortDescription}</p>
              <p className="flex items-center gap-2 text-sm">
                <ShieldCheckIcon className="size-4 shrink-0 text-primary" aria-hidden />
                {p.warranty.available && p.warranty.durationMonths ? (
                  <span>
                    {t("sales.public.warrantyFrom", { count: p.warranty.durationMonths })}
                    {p.warranty.description ? ` · ${p.warranty.description}` : ""}
                  </span>
                ) : (
                  <span className="text-muted-foreground">{t("sales.public.noWarrantyInfo")}</span>
                )}
              </p>

              {available ? (
                <ContactDealerButtons productId={p.id} title={p.title} phone={p.dealer.phone} size="lg" />
              ) : (
                <p role="status" className="rounded-lg border border-border bg-muted px-3 py-2.5 text-sm font-medium">
                  {t("sales.public.notAvailableNotice")}
                </p>
              )}

              <div className="rounded-xl border border-border bg-card p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("sales.public.dealerTitle")}</p>
                <p className="mt-1 flex items-center gap-2 font-semibold">
                  <StoreIcon className="size-4 text-primary" aria-hidden /> {p.dealer.businessName}
                  <BadgeCheckIcon className="size-4 text-success" aria-hidden />
                </p>
                {p.dealer.city ? (
                  <p className="mt-0.5 flex items-center gap-2 text-sm text-muted-foreground">
                    <MapPinIcon className="size-4" aria-hidden /> {p.dealer.city}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </section>

      <Section>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-8">
            <div>
              <h2 className="text-lg font-semibold">{t("sales.public.about")}</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-foreground">{p.description}</p>
            </div>
            {specs.length ? (
              <div>
                <h2 className="text-lg font-semibold">{t("sales.public.specs")}</h2>
                <dl className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-sm">
                  {specs.map((r) => (
                    <div key={r.label} className="grid grid-cols-2 gap-3 px-4 py-2.5">
                      <dt className="text-muted-foreground">{r.label}</dt>
                      <dd className="font-medium">{r.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}
            {p.returnPolicy ? (
              <div>
                <h2 className="text-lg font-semibold">{t("sales.public.returnPolicy")}</h2>
                <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{p.returnPolicy}</p>
              </div>
            ) : null}
          </div>
          {available ? (
            <div id="enquire" className="h-fit scroll-mt-24 rounded-2xl border border-border bg-card p-5 shadow-xs lg:sticky lg:top-24">
              <h2 className="text-lg font-semibold">{t("sales.enquiryForm.title")}</h2>
              <div className="mt-3">
                <EnquiryForm productId={p.id} />
              </div>
            </div>
          ) : null}
        </div>
        <p className="mt-8 flex items-start gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
          <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          {t("sales.public.disclaimer")}
        </p>
      </Section>

      {related.length ? (
        <Section tinted>
          <h2 className="text-xl font-semibold">{t("sales.public.related")}</h2>
          <ul className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((r, i) => (
              <li key={r.id} className="flex">
                <ProductCard p={r} imageUrl={publicImageUrl(bucket, r.images[0])} t={t} locale={locale} index={i} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
