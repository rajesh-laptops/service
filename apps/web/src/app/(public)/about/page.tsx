import { ClipboardCheckIcon, LanguagesIcon, MessageCircleIcon, ShieldCheckIcon } from "lucide-react";
import type { Metadata } from "next";
import { PageHero, Section } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";
import { loadPublicProfile } from "@/lib/public/profile";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return { title: t("site.nav.about") };
}

export default async function AboutPage() {
  const { t } = await getServerTranslator();
  const profile = await loadPublicProfile();
  const points = [
    { icon: ClipboardCheckIcon, title: t("about.points.approval.title"), body: t("about.points.approval.body") },
    { icon: MessageCircleIcon, title: t("about.points.updates.title"), body: t("about.points.updates.body") },
    { icon: LanguagesIcon, title: t("about.points.language.title"), body: t("about.points.language.body") },
    { icon: ShieldCheckIcon, title: t("about.points.records.title"), body: t("about.points.records.body") },
  ];
  return (
    <>
      <PageHero eyebrow={t("site.nav.about")} title={profile?.businessName ?? t("app.name")} description={profile?.tagline ?? t("about.description")} />
      <Section>
        <div className="grid gap-4 sm:grid-cols-2">
          {points.map((p) => (
            <div key={p.title} className="rounded-2xl border border-border bg-card p-6">
              <p.icon className="size-6 text-primary" />
              <h2 className="mt-4 font-semibold">{p.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{p.body}</p>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
