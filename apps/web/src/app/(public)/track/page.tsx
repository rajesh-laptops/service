import type { Metadata } from "next";
import { TrackRepair } from "@/features/public/track";
import { PageHero, Section } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { alternates: { canonical: "/track" }, title: "Track Laptop Repair Status", description: "Check your laptop repair status at Rajesh Laptop Repairs, Karimnagar with your Repair ID and phone number." };
}

export default async function TrackPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; approvalToken?: string; token?: string; k?: string }>;
}) {
  const { t } = await getServerTranslator();
  const { id, approvalToken, token, k } = await searchParams;
  const rawToken = typeof approvalToken === "string" ? approvalToken : typeof token === "string" ? token : "";
  return (
    <>
      <PageHero eyebrow={t("site.nav.track")} title={t("track.title")} description={t("track.description")} />
      <Section className="max-w-3xl pt-10 sm:pt-12">
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <TrackRepair
            initialCode={typeof id === "string" ? id.slice(0, 32).toUpperCase() : ""}
            initialApprovalToken={rawToken.trim().slice(0, 128)}
            initialKey={typeof k === "string" ? k.trim().slice(0, 64) : ""}
          />
        </div>
      </Section>
    </>
  );
}
