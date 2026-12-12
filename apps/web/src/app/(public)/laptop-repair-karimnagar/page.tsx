import { ArrowRightIcon, CheckCircle2Icon, MapPinIcon, PhoneIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { prettyPhone, resolveBusinessInfo, telHref } from "@/config/business";
import { BRANDS_CATALOG, SERVICES_CATALOG } from "@/config/services-catalog";
import { VisitUs } from "@/features/public/business";
import { PageHero, Section, SectionHeading } from "@/features/public/section";
import { BreadcrumbJsonLd, FaqJsonLd } from "@/features/public/seo";
import { loadPublicProfile } from "@/lib/public/profile";

export const revalidate = 300;

/*
 * Local landing page for searches such as "laptop repair Karimnagar", "laptop service center
 * Karimnagar" and "best laptop repair Telangana". Content is real business information only
 * (address, hours, services, brands); no invented ratings, counts or awards.
 */

export const metadata: Metadata = {
  title: { absolute: "Laptop Repair in Karimnagar | Laptop Service Center – Rajesh Laptop Repairs" },
  description:
    "Laptop repair in Karimnagar: chip-level, screen, battery, keyboard and SSD repairs for all brands at Rajesh Laptop Repairs, Mukarampura. Open daily 10 AM–10 PM.",
  alternates: { canonical: "/laptop-repair-karimnagar" },
  openGraph: {
    title: "Laptop Repair & Service Center in Karimnagar — Rajesh Laptop Repairs",
    description: "All-brand laptop repair and chip-level service in Mukarampura, Karimnagar, Telangana. Open daily 10 AM–10 PM.",
    url: "/laptop-repair-karimnagar",
    images: [{ url: "/images/service-screen-display.jpg", alt: "Laptop display repair at Rajesh Laptop Repairs, Karimnagar" }],
  },
};

const CORE_SERVICES = [
  "chip-level-motherboard-repair",
  "laptop-not-powering-on",
  "laptop-screen-replacement",
  "battery-replacement",
  "charging-port-dc-jack-repair",
  "keyboard-replacement",
  "cooling-fan-overheating-repair",
  "ssd-hdd-upgrades",
  "hinge-body-panel-repair",
  "macbook-repair",
] as const;

const NEARBY = ["Karimnagar town", "Mukarampura", "Kothirampur", "Huzurabad", "Jammikunta", "Choppadandi", "Manakondur", "Sircilla", "Vemulawada", "Jagtial", "Peddapalli", "Ramagundam"];

const FAQS = [
  {
    question: "Where is Rajesh Laptop Repairs in Karimnagar?",
    answer: "Ground Floor, Sai Shikara Plaza, Vemulawada Road, beside Jafri Masjid Lane, near Geetha Bhavan, Mukarampura, Karimnagar, Telangana 505001.",
  },
  {
    question: "What are the shop timings?",
    answer: "Open every day, Monday to Sunday, 10:00 AM to 10:00 PM (IST).",
  },
  {
    question: "Which laptop brands do you repair?",
    answer: "Dell, HP, Lenovo, ASUS, Acer, MSI and Apple MacBook, including business, gaming and student laptops.",
  },
  {
    question: "Do you repair laptops at chip level?",
    answer: "Yes. We diagnose and repair motherboard faults at component level, including no-power, no-display, charging and short-circuit problems, instead of replacing the whole board where a repair is possible.",
  },
  {
    question: "Will I know the cost before the repair starts?",
    answer: "Yes. After diagnosis you receive an estimate, and work starts only after you approve it. You can follow every stage online with your Repair ID.",
  },
  {
    question: "How do I book a laptop repair in Karimnagar?",
    answer: "Book a drop-off slot online at laptoprefix.in/slot, call us, or walk in during shop hours. You get a Repair ID to track the repair.",
  },
] as const;

export default async function KarimnagarLandingPage() {
  const profile = await loadPublicProfile();
  const info = resolveBusinessInfo(profile);
  const services = CORE_SERVICES.map((slug) => SERVICES_CATALOG.find((s) => s.slug === slug)).filter((s): s is (typeof SERVICES_CATALOG)[number] => !!s);

  return (
    <>
      <BreadcrumbJsonLd items={[{ name: "Home", path: "/" }, { name: "Laptop Repair in Karimnagar", path: "/laptop-repair-karimnagar" }]} />
      <FaqJsonLd faqs={FAQS} />

      <PageHero
        eyebrow="Karimnagar · Telangana"
        title="Laptop Repair & Service Center in Karimnagar"
        description={`${info.businessName} (LAPTOPREFIX) repairs laptops of every brand in Mukarampura, Karimnagar — from chip-level motherboard faults to screens, batteries and upgrades. Open daily 10 AM – 10 PM.`}
      >
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild size="lg" className="rounded-full px-6">
            <Link href="/slot">Book a Repair <ArrowRightIcon className="size-4" /></Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="rounded-full px-6">
            <a href={telHref(info.primaryPhone)}><PhoneIcon className="size-4" /> {prettyPhone(info.primaryPhone)}</a>
          </Button>
          <Button asChild size="lg" variant="ghost" className="rounded-full px-5">
            <a href={info.directionsUrl} target="_blank" rel="noreferrer"><MapPinIcon className="size-4" /> Get directions</a>
          </Button>
        </div>
        <p className="mt-4 text-sm text-muted-foreground" lang="te">కరీంనగర్‌లో అన్ని బ్రాండ్ల ల్యాప్‌టాప్ రిపేర్ & సర్వీస్ సెంటర్ — ముకరంపుర, ప్రతిరోజూ ఉదయం 10 నుండి రాత్రి 10 వరకు.</p>
      </PageHero>

      <Section>
        <SectionHeading eyebrow="Why customers choose us" title="Skilled, transparent laptop repair in Karimnagar" />
        <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[
            "Chip-level motherboard repair, not just part swapping",
            "Estimate first — work starts only after you approve it",
            "Track your repair online with your Repair ID",
            "All major brands: Dell, HP, Lenovo, ASUS, Acer, MSI, MacBook",
          ].map((item) => (
            <li key={item} className="liquid-card flex items-start gap-3 rounded-2xl p-4 text-sm">
              <CheckCircle2Icon className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section tinted>
        <SectionHeading eyebrow="Services" title="Laptop repair services in Karimnagar" />
        <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((svc) => (
            <li key={svc.slug}>
              <Link href={`/services/${svc.slug}`} className="liquid-card card-interactive block h-full rounded-2xl p-4">
                <span className="block font-semibold text-navy dark:text-foreground">{svc.title} in Karimnagar</span>
                <span className="mt-1 block text-sm text-muted-foreground">{svc.summary}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-5 text-sm"><Link href="/services" className="font-semibold text-primary hover:underline">See all laptop repair services →</Link></p>
      </Section>

      <Section>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <div>
            <SectionHeading eyebrow="Brands" title="Brand laptop service in Karimnagar" />
            <ul className="mt-5 flex flex-wrap gap-2">
              {BRANDS_CATALOG.map((b) => (
                <li key={b.slug}>
                  <Link href={`/brands/${b.slug}`} className="inline-flex rounded-full border border-border bg-card px-3.5 py-1.5 text-sm font-medium hover:border-primary hover:text-primary">
                    {b.name} laptop repair
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <SectionHeading eyebrow="Areas we serve" title="Customers across Karimnagar district" />
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              Customers visit our Mukarampura shop from {NEARBY.join(", ")} and other towns in Telangana. Book a slot online so your laptop is checked as soon as you arrive.
            </p>
          </div>
        </div>
      </Section>

      <VisitUs profile={profile} />

      <Section tinted>
        <SectionHeading eyebrow="FAQ" title="Laptop repair in Karimnagar — common questions" />
        <div className="mt-6 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {FAQS.map((f) => (
            <details key={f.question} className="liquid-card group rounded-2xl p-4">
              <summary className="cursor-pointer list-none font-semibold text-navy marker:hidden dark:text-foreground">{f.question}</summary>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.answer}</p>
            </details>
          ))}
        </div>
      </Section>
    </>
  );
}
