import { ClockIcon, MailIcon, MapPinIcon, MessageCircleIcon, PhoneIcon } from "lucide-react";
import type { Metadata } from "next";
import { ContactForm } from "@/features/public/forms";
import { PageHero, Section } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadPublicProfile } from "@/lib/public/profile";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("site.nav.contact") };
}

export default async function ContactPage() {
  const { t } = await getServerTranslator();
  const profile = await loadPublicProfile();
  const p = profile?.configured ? profile : null;
  const wa = p?.whatsappNumber?.replace(/[^\d]/g, "");
  return (
    <>
      <PageHero eyebrow={t("site.nav.contact")} title={t("contact.title")} description={t("contact.description")} />
      <Section>
        <div className="grid gap-8 lg:grid-cols-[1fr_1.2fr]">
          <div className="space-y-4">
            {p ? (
              <ul className="space-y-4 rounded-2xl border border-border bg-card p-6 text-sm">
                {p.address ? <li className="flex gap-3"><MapPinIcon className="size-5 shrink-0 text-primary" />{p.mapUrl ? <a className="hover:underline" href={p.mapUrl} target="_blank" rel="noreferrer">{p.address}</a> : p.address}</li> : null}
                {p.phone ? <li className="flex gap-3"><PhoneIcon className="size-5 shrink-0 text-primary" /><a className="hover:underline" href={`tel:${p.phone}`}>{p.phone}</a></li> : null}
                {wa ? <li className="flex gap-3"><MessageCircleIcon className="size-5 shrink-0 text-primary" /><a className="hover:underline" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">WhatsApp</a></li> : null}
                {p.email ? <li className="flex gap-3"><MailIcon className="size-5 shrink-0 text-primary" /><a className="hover:underline" href={`mailto:${p.email}`}>{p.email}</a></li> : null}
                <li className="flex gap-3">
                  <ClockIcon className="size-5 shrink-0 text-primary" />
                  <ul className="grid flex-1 gap-1">
                    {p.workingHours.map((h) => (
                      <li key={h.day} className="flex justify-between gap-4"><span>{t(`weekdaysLong.${h.day}` as never)}</span><span className="text-muted-foreground">{h.open ? `${h.from} – ${h.to}` : t("contact.closed")}</span></li>
                    ))}
                  </ul>
                </li>
              </ul>
            ) : null}
          </div>
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h2 className="mb-4 font-semibold">{t("contact.formTitle")}</h2>
            <ContactForm />
          </div>
        </div>
      </Section>
    </>
  );
}
