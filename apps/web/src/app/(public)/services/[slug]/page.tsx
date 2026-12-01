import { ArrowLeftIcon, ArrowRightIcon, CheckCircle2Icon, MessageCircleIcon, PhoneIcon, WrenchIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { BUSINESS_DEFAULTS, prettyPhone, resolveBusinessInfo, telHref, waHref } from "@/config/business";
import { SERVICES_CATALOG, findServiceBySlug } from "@/config/services-catalog";
import { BrandsStrip } from "@/features/public/business";
import { FaqAccordion } from "@/features/public/faq-accordion";
import { Section, SectionHeading } from "@/features/public/section";
import { FaqJsonLd, ServiceJsonLd } from "@/features/public/seo";
import { loadPublicProfile } from "@/lib/public/profile";

export function generateStaticParams() {
  return SERVICES_CATALOG.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const service = findServiceBySlug(slug);
  if (!service) return { title: "Service Not Found" };
  return {
    title: `${service.title} in Karimnagar`,
    description: `${service.summary} Visit ${BUSINESS_DEFAULTS.name}, Karimnagar for transparent diagnostics and repair.`,
    openGraph: {
      title: `${service.title} · ${BUSINESS_DEFAULTS.name} Karimnagar`,
      description: service.summary,
      images: [{ url: service.image, alt: service.imageAlt }],
    },
  };
}

export default async function ServiceDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const service = findServiceBySlug(slug);
  if (!service) notFound();

  const profile = await loadPublicProfile();
  const info = resolveBusinessInfo(profile);
  const related = SERVICES_CATALOG.filter((s) => s.slug !== service.slug && s.group === service.group).slice(0, 3);

  return (
    <>
      <ServiceJsonLd service={service} />
      <FaqJsonLd faqs={service.faqs} />

      <section className="border-b border-border bg-gradient-to-b from-muted/50 to-background">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
          <Link href="/services" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
            <ArrowLeftIcon className="size-4" /> All Repair Services
          </Link>

          <div className="mt-6 grid items-center gap-8 lg:grid-cols-[1.08fr_0.92fr]">
            <div>
              <p className="text-xs font-semibold tracking-wider text-primary uppercase">{service.group} · Karimnagar</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">{service.title}</h1>
              <p className="mt-4 text-base leading-relaxed text-muted-foreground">{service.overview}</p>

              <div className="mt-6 flex flex-wrap gap-3">
                <Button asChild size="lg">
                  <Link href={`/book-repair?category=${service.bookingCategory}`}>
                    Book This Service <ArrowRightIcon className="size-4" />
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="border-emerald-600/40 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
                >
                  <a
                    href={waHref(info.whatsappNumber, `Hello Rajesh Laptop Repairs, I would like to enquire about ${service.title}.`)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircleIcon className="size-4" /> WhatsApp Enquiry
                  </a>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <a href={telHref(info.primaryPhone)}>
                    <PhoneIcon className="size-4" /> {prettyPhone(info.primaryPhone)}
                  </a>
                </Button>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element -- local static generated asset */}
              <img src={service.image} alt={service.imageAlt} className="aspect-[4/3] w-full object-cover" />
              <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
                Illustrative technical image · {info.businessName}, Mukarampura, Karimnagar.
              </p>
            </div>
          </div>
        </div>
      </section>

      <Section>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
            <h2 className="text-lg font-semibold text-foreground">Common Symptoms We Diagnose</h2>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              {service.symptoms.map((sym) => (
                <li key={sym} className="flex gap-2.5">
                  <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>{sym}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
            <h2 className="text-lg font-semibold text-foreground">Our Diagnostic &amp; Repair Approach</h2>
            <ol className="mt-4 space-y-3 text-sm text-muted-foreground">
              {service.repairProcess.map((step, i) => (
                <li key={step} className="flex gap-3">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary-soft font-mono text-[11px] font-semibold text-primary">
                    {i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </Section>

      <Section tinted>
        <div className="mx-auto max-w-3xl">
          <SectionHeading
            align="center"
            eyebrow="Service FAQs"
            title={`Common Questions About ${service.shortTitle}`}
          />
          <div className="mt-8">
            <FaqAccordion items={service.faqs} />
          </div>
        </div>
      </Section>

      <Section>
        <SectionHeading
          align="center"
          eyebrow="Multi-Brand Coverage"
          title="Brands Covered for This Service"
        />
        <div className="mt-6">
          <BrandsStrip />
        </div>
      </Section>

      {related.length > 0 ? (
        <Section tinted>
          <SectionHeading eyebrow="Related Services" title={`More in ${service.group}`} />
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {related.map((r) => (
              <Link
                key={r.slug}
                href={`/services/${r.slug}`}
                className="group rounded-2xl border border-border bg-card p-5 shadow-xs transition-all hover:-translate-y-0.5 hover:border-primary/40"
              >
                <WrenchIcon className="size-4 text-primary" />
                <h3 className="mt-3 font-semibold text-foreground group-hover:text-primary">{r.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{r.summary}</p>
              </Link>
            ))}
          </div>
        </Section>
      ) : null}
    </>
  );
}
