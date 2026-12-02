import { ArrowLeftIcon, ArrowRightIcon, CheckCircle2Icon, MessageCircleIcon, PhoneIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { BUSINESS_DEFAULTS, prettyPhone, resolveBusinessInfo, telHref, waHref } from "@/config/business";
import { BRANDS_CATALOG, SERVICES_CATALOG, findBrandBySlug } from "@/config/services-catalog";
import { Section, SectionHeading } from "@/features/public/section";
import { loadPublicProfile } from "@/lib/public/profile";

export function generateStaticParams() {
  return BRANDS_CATALOG.map((b) => ({ slug: b.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const brand = findBrandBySlug(slug);
  if (!brand) return { title: "Brand Not Found" };
  return {
    title: `${brand.name} Laptop Repair in Karimnagar`,
    description: `${brand.summary} Visit ${BUSINESS_DEFAULTS.name}, Karimnagar.`,
  };
}

export default async function BrandDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const brand = findBrandBySlug(slug);
  if (!brand) notFound();

  const profile = await loadPublicProfile();
  const info = resolveBusinessInfo(profile);

  return (
    <>
      <section className="border-b border-border bg-muted/35">
        <div className="animate-page-enter mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
          <Link href="/services" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeftIcon className="size-4" /> All Repair Services
          </Link>

          <div className="mt-6 grid items-center gap-8 lg:grid-cols-[1.08fr_0.92fr]">
            <div>
              <p className="text-xs font-semibold tracking-wider text-brand-accent uppercase">Independent Multi-Brand Service · Karimnagar</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                {brand.name} Repair &amp; Chip-Level Service in Karimnagar
              </h1>
              <p className="mt-3 text-sm font-medium text-foreground">Models serviced: {brand.series}</p>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">{brand.summary}</p>

              <div className="mt-6 flex flex-wrap gap-3">
                <Button asChild size="lg" variant="accent">
                  <Link href={`/book-repair?brand=${encodeURIComponent(brand.bookingBrand)}`}>
                    Book {brand.name} Repair <ArrowRightIcon className="size-4" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="border-success/35 text-success hover:bg-success-soft hover:text-success">
                  <a
                    href={waHref(info.whatsappNumber, `Hello Rajesh Laptop Repairs, I need repair assistance for my ${brand.name} laptop.`)}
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
              <img src={brand.image} alt={`Illustrative technical service photo for ${brand.name} laptops`} className="aspect-[4/3] w-full object-cover" />
              <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
                Independent laptop repair specialist — {info.businessName}, Karimnagar.
              </p>
            </div>
          </div>
        </div>
      </section>

      <Section>
        <SectionHeading eyebrow="Common Faults" title={`Typical ${brand.name} Repairs We Handle`} />
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {brand.commonRepairs.map((item) => (
            <li key={item} className="flex items-start gap-2.5 rounded-xl border border-border bg-card p-4 text-sm text-foreground shadow-xs">
              <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section tinted>
        <SectionHeading eyebrow="All Services" title={`Available Services for ${brand.name} Laptops`} />
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SERVICES_CATALOG.map((svc) => (
            <Link
              key={svc.slug}
              href={`/services/${svc.slug}`}
              className="group flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3.5 text-sm font-medium text-foreground transition-colors hover:border-brand-accent/40 hover:text-primary"
            >
              <span>{svc.title}</span>
              <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-brand-accent" />
            </Link>
          ))}
        </div>
      </Section>
    </>
  );
}
