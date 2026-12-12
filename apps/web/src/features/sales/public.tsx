import { PRODUCT_CATEGORIES, PRODUCT_CATEGORY_SLUGS, type ProductCategory } from "@lsc/constants";
import type { PublicProduct } from "@lsc/shared-types";
import type { PublicProductPage } from "@lsc/server";
import { AlertTriangleIcon, LaptopIcon, SearchXIcon, ShieldCheckIcon, StoreIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import type { Locale } from "@lsc/constants";
import type { TFunction, TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/utils/format";
import { CatalogueFilters, ContactDealerButtons } from "./public-client";

export const categoryPath = (c: ProductCategory | null) => (c ? `/laptops/${PRODUCT_CATEGORY_SLUGS[c]}` : "/laptops");

const rupees = (paise: number, locale: Locale) => formatCurrency(paise, locale).replace(/\.00$/, "");

function cardSpecs(p: PublicProduct, t: TFunction): string[] {
  const s = p.specifications;
  const cpu = [s.processorBrand, s.processorModel, s.processorGeneration].filter(Boolean).join(" ");
  const storage = s.storageGb ? `${s.storageGb >= 1024 && s.storageGb % 1024 === 0 ? `${s.storageGb / 1024} TB` : `${s.storageGb} GB`}${s.storageType ? ` ${t(`sales.storageType.${s.storageType}` as TranslationKey)}` : ""}` : null;
  return [cpu || null, s.ramGb ? `${s.ramGb} GB RAM` : null, storage].filter((x): x is string => !!x);
}

export function PublicPrice({ p, t, locale, large }: { p: PublicProduct; t: TFunction; locale: Locale; large?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <span className={cn("font-semibold tabular-nums text-foreground", large ? "text-3xl" : "text-xl")}>{rupees(p.pricePaise, locale)}</span>
      {p.originalPricePaise && p.discountPercent ? (
        <>
          <span className="text-sm text-muted-foreground line-through tabular-nums">
            <span className="sr-only">{t("sales.public.originalPrice")} </span>
            {rupees(p.originalPricePaise, locale)}
          </span>
          <span className="rounded-md bg-success/10 px-1.5 py-0.5 text-xs font-semibold text-success">{t("sales.public.off", { percent: p.discountPercent })}</span>
        </>
      ) : null}
      {p.priceNegotiable ? <span className="text-xs font-medium text-muted-foreground">· {t("sales.public.negotiable")}</span> : null}
    </div>
  );
}

export function ProductCard({ p, imageUrl, t, locale, index = 0 }: { p: PublicProduct; imageUrl: string | null; t: TFunction; locale: Locale; index?: number }) {
  const specs = cardSpecs(p, t);
  const href = `/laptops/${p.slug}`;
  return (
    <article
      className="group flex animate-in flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs fade-in-0 slide-in-from-bottom-2 transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-1 hover:border-primary/30 hover:shadow-card-hover motion-reduce:animate-none motion-reduce:transform-none"
      style={{ animationDelay: `${Math.min(index, 8) * 40}ms`, animationFillMode: "both" }}
    >
      <Link href={href} className="relative block aspect-[4/3] overflow-hidden bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" tabIndex={-1} aria-hidden>
        {imageUrl ? (
          <Image src={imageUrl} alt="" fill sizes="(min-width: 1280px) 300px, (min-width: 640px) 45vw, 100vw" className="object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none" />
        ) : (
          <span className="flex size-full items-center justify-center text-muted-foreground">
            <LaptopIcon className="size-10" />
          </span>
        )}
        <span className="absolute left-3 top-3 rounded-full bg-card/95 px-2.5 py-0.5 text-[11px] font-semibold text-foreground shadow-xs">{t(`sales.condition.${p.condition}` as TranslationKey)}</span>
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {t(`sales.brand.${p.brand}` as TranslationKey)} · {p.model}
        </p>
        <h3 className="line-clamp-2 font-semibold leading-snug">
          <Link href={href} className="hover:text-primary focus-visible:outline-none focus-visible:underline">
            {p.title}
          </Link>
        </h3>
        {specs.length ? (
          <ul className="flex flex-wrap gap-1.5" aria-label={t("sales.public.specs")}>
            {specs.map((s) => (
              <li key={s} className="rounded-md bg-muted px-2 py-0.5 text-xs text-foreground">
                {s}
              </li>
            ))}
          </ul>
        ) : null}
        <PublicPrice p={p} t={t} locale={locale} />
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <StoreIcon className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{t("sales.public.soldBy", { name: p.dealer.businessName })}</span>
        </p>
        <div className="mt-auto space-y-2 pt-2">
          <Button asChild variant="outline" className="w-full">
            <Link href={href}>{t("sales.public.viewDetails")}</Link>
          </Button>
          <ContactDealerButtons productId={p.id} title={p.title} phone={p.dealer.phone} size="sm" />
        </div>
      </div>
    </article>
  );
}

function pageHref(base: string, sp: Record<string, string | string[] | undefined>, page: number) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    const val = Array.isArray(v) ? v[0] : v;
    if (val && k !== "page") q.set(k, val);
  }
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return `${base}${s ? `?${s}` : ""}`;
}

export function CatalogueView({
  category,
  data,
  search,
  bucket,
  t,
  locale,
}: {
  category: ProductCategory | null;
  data: { result: PublicProductPage; failed: boolean; hasAny: boolean };
  search: Record<string, string | string[] | undefined>;
  bucket: string | null;
  t: TFunction;
  locale: Locale;
}) {
  const base = categoryPath(category);
  const { result } = data;
  const img = (path: string | undefined) => (path && /^https:\/\//i.test(path) ? path : bucket && path ? `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(path)}?alt=media` : null);
  const tabs: (ProductCategory | null)[] = [null, ...PRODUCT_CATEGORIES];

  return (
    <div className="space-y-6">
      <nav aria-label={t("sales.public.browseCategory")} className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
          {tabs.map((c) => {
            const active = c === category;
            return (
              <li key={c ?? "all"}>
                <Link
                  href={categoryPath(c)}
                  aria-current={active ? "page" : undefined}
                  className={cn("inline-flex h-10 items-center rounded-full border px-4 text-sm font-medium transition-colors", active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-accent")}
                >
                  {c ? t(`sales.category.${c}` as TranslationKey) : t("sales.public.all")}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <Suspense fallback={<div className="h-11 rounded-lg bg-muted" />}>
        <CatalogueFilters basePath={base} total={result.total} />
      </Suspense>

      {data.failed ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card px-6 py-14 text-center" role="alert">
          <AlertTriangleIcon className="size-8 text-warning" aria-hidden />
          <p className="font-medium">{t("sales.public.error")}</p>
          <Button asChild variant="outline">
            <Link href={pageHref(base, search, result.page)}>{t("sales.public.retry")}</Link>
          </Button>
        </div>
      ) : result.items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center">
          <SearchXIcon className="size-8 text-muted-foreground" aria-hidden />
          <p className="font-medium">{data.hasAny ? t("sales.public.empty") : t("sales.public.noneYet")}</p>
          <p className="max-w-md text-sm text-muted-foreground">{t("sales.public.emptyHint")}</p>
          {data.hasAny ? (
            <Button asChild variant="outline">
              <Link href={base}>{t("sales.public.clear")}</Link>
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {result.items.map((p, i) => (
              <li key={p.id} className="flex">
                <div className="flex w-full">
                  <ProductCard p={p} imageUrl={img(p.images[0])} t={t} locale={locale} index={i} />
                </div>
              </li>
            ))}
          </ul>
          {result.pageCount > 1 ? (
            <nav className="flex items-center justify-between gap-3" aria-label="Pagination">
              <Button asChild variant="outline" className={cn(result.page <= 1 && "pointer-events-none opacity-50")} aria-disabled={result.page <= 1}>
                <Link href={pageHref(base, search, result.page - 1)} scroll>
                  {t("sales.public.prev")}
                </Link>
              </Button>
              <p className="text-sm text-muted-foreground">{t("sales.public.page", { page: result.page, count: result.pageCount })}</p>
              <Button asChild variant="outline" className={cn(result.page >= result.pageCount && "pointer-events-none opacity-50")} aria-disabled={result.page >= result.pageCount}>
                <Link href={pageHref(base, search, result.page + 1)} scroll>
                  {t("sales.public.next")}
                </Link>
              </Button>
            </nav>
          ) : null}
        </>
      )}

      <p className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
        <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        {t("sales.public.disclaimer")}
      </p>
    </div>
  );
}
