import { PageHero, Section } from "@/features/public/section";
import type { TFunction } from "@/lib/i18n/types";

/** Renders a legal page from `legal.{doc}.sections.N.{title,body}` keys. */
export function LegalPage({ t, doc, count, businessName }: { t: TFunction; doc: "privacy" | "terms"; count: number; businessName: string }) {
  return (
    <>
      <PageHero title={t(`legal.${doc}.title` as never)} description={t(`legal.${doc}.intro` as never, { business: businessName })} />
      <Section className="max-w-3xl pt-10 sm:pt-12">
        <div className="space-y-8">
          {Array.from({ length: count }, (_, i) => (
            <section key={i}>
              <h2 className="text-lg font-semibold">{t(`legal.${doc}.sections.${i}.title` as never)}</h2>
              <p className="mt-2 leading-relaxed text-muted-foreground">{t(`legal.${doc}.sections.${i}.body` as never, { business: businessName })}</p>
            </section>
          ))}
        </div>
      </Section>
    </>
  );
}
