import type { ProductCategory } from "@lsc/constants";
import { CatalogueView } from "@/features/sales/public";
import { PageHero, Section } from "@/features/public/section";
import { clientEnv } from "@/lib/env/client-env";
import { getServerTranslator } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";
import { loadCatalogue, type CatalogueSearch } from "@/lib/public/laptops";

/** Shared server-rendered catalogue for /laptops and its category pages. */
export async function CataloguePage({ category, searchParams }: { category: ProductCategory | null; searchParams: Promise<CatalogueSearch> }) {
  const search = await searchParams;
  const [{ t, locale }, data] = await Promise.all([getServerTranslator(), loadCatalogue(search, category)]);
  return (
    <>
      <PageHero eyebrow={t("sales.public.eyebrow")} title={category ? t(`sales.category.${category}` as TranslationKey) : t("sales.public.title")} description={t("sales.public.description")} />
      <Section>
        <CatalogueView category={category} data={data} search={search} bucket={clientEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? null} t={t} locale={locale} />
      </Section>
    </>
  );
}
