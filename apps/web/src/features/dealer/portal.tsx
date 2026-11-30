"use client";

import { PROBLEM_CATEGORIES, SUPPORTED_LOCALES, type DealerTxnType } from "@lsc/constants";
import type { DealerProfile, DealerSubmissionDoc, DealerTransactionDoc, EstimateDoc, ServiceJobDoc, TimelineEvent } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy, where } from "firebase/firestore";
import { ArrowLeftIcon, FileDownIcon, LaptopIcon, ReceiptIcon, SendIcon, StoreIcon, WalletIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { SchemaForm } from "@/components/app/schema-form";
import { Timeline } from "@/components/app/timeline";
import { DetailList } from "@/components/dialogs/detail-drawer";
import { StatCard } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/feedback/empty-state";
import { ServiceStatusBadge, SubmissionStatusBadge } from "@/components/feedback/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/auth-provider";
import { useOptions } from "@/features/admin/operations";
import { EstimateCard } from "@/features/services/job-workspace";
import { SelfProfile } from "@/features/staff/portal";
import { useCommand } from "@/hooks/use-command";
import { newRequestId } from "@/lib/api/client";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/provider";
import { formatDate, formatDateTime, formatPhone } from "@/lib/utils/format";

function useDealer() {
  const { profile } = useAuth();
  const did = profile?.dealerId ?? null;
  return { did, ready: !!did };
}

function useSubmissions() {
  const { did } = useDealer();
  return useLiveCollection<DealerSubmissionDoc>(did ? "dealerSubmissions" : null, [where("dealerId", "==", did ?? "-"), orderBy("createdAt", "desc")], [did]);
}

export function DealerDashboard() {
  const { t, locale } = useI18n();
  const { did } = useDealer();
  const dealer = useLiveDoc<DealerProfile>(did ? `dealerProfiles/${did}` : null, [did]);
  const subs = useSubmissions();
  const list = subs.data ?? [];
  const n = (st: string[]) => list.filter((s) => st.includes(s.status)).length;
  return (
    <PortalPage title={dealer.data?.businessName ?? t("nav.items.dashboard")} description={dealer.data ? `${dealer.data.code} · ${dealer.data.ownerName}` : undefined} actions={<Button asChild><Link href="/dealer/submit-laptop"><SendIcon /> {t("nav.items.submitLaptop")}</Link></Button>}>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("dealerPortal.total")} value={list.length} icon={LaptopIcon} tone="blue" />
        <StatCard label={t("dealerPortal.inReview")} value={n(["SUBMITTED", "UNDER_REVIEW", "NEEDS_INFORMATION"])} icon={StoreIcon} tone="amber" />
        <StatCard label={t("dealerPortal.inService")} value={n(["CONVERTED_TO_SERVICE", "ACCEPTED"])} icon={LaptopIcon} tone="navy" />
        <StatCard testId="dealer-balance" label={t("dealers.balance")} value={<Money paise={dealer.data?.balancePaise ?? 0} />} icon={WalletIcon} tone="green" />
      </section>
      <Card>
        <CardHeader><CardTitle>{t("dealerPortal.recent")}</CardTitle></CardHeader>
        <CardContent>
          {list.length === 0 ? <EmptyState size="compact" icon={LaptopIcon} title={t("submissions.empty")} action={<Button asChild size="sm"><Link href="/dealer/submit-laptop">{t("nav.items.submitLaptop")}</Link></Button>} /> : (
            <ul className="divide-y divide-border">{list.slice(0, 8).map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <Link href={`/dealer/submissions/${s.id}`} className="font-mono text-xs text-primary hover:underline">{s.code}</Link>
                <span className="flex-1 truncate">{s.endCustomerName} · {s.laptop.brand} {s.laptop.model}</span>
                <span className="text-xs text-muted-foreground">{s.createdAt ? formatDate(s.createdAt.toDate(), locale) : ""}</span>
                {s.serviceStatus ? <ServiceStatusBadge status={s.serviceStatus} /> : <SubmissionStatusBadge status={s.status} />}
              </li>
            ))}</ul>
          )}
        </CardContent>
      </Card>
    </PortalPage>
  );
}

export function DealerSubmit() {
  const { t } = useI18n();
  const { did } = useDealer();
  const router = useRouter();
  const o = useOptions();
  const [requestId] = useState(newRequestId);
  const { run } = useCommand<{ submissionId: string; code: string }>("createDealerSubmission", { success: (d) => t("dealerPortal.submitted", { code: d.code }) });
  if (!did) return null;
  return (
    <PortalPage title={t("nav.items.submitLaptop")} description={t("dealerPortal.submitHint")}>
      <Card><CardContent>
        <SchemaForm testId="dealer-submit" columns={2} schema={S.dealerSubmissionSchema} submitLabel={t("dealerPortal.submit")} extra={{ clientRequestId: requestId }} initial={{ preferredLocale: "en", "laptop.brand": "Dell" }}
          onSubmit={async (input) => { const r = await run(input); if (r.ok) router.push(`/dealer/submissions/${r.data.submissionId}`); }}
          fields={[
            { name: "endCustomerName", label: t("submissions.endCustomer"), type: "text", required: true },
            { name: "endCustomerPhone", label: t("fields.mobile"), type: "phone", required: true },
            { name: "laptop.brand", label: t("fields.brand"), type: "select", options: o.brands, required: true },
            { name: "laptop.model", label: t("fields.model"), type: "text", required: true },
            { name: "laptop.serialNumber", label: t("fields.serialNumber"), type: "text" },
            { name: "problemCategory", label: t("fields.category"), type: "select", options: PROBLEM_CATEGORIES.map((c) => ({ value: c, label: t(`categories.${c}`) })), required: true },
            { name: "description", label: t("fields.description"), type: "textarea", required: true, wide: true, description: t("booking.descriptionHint") },
            { name: "physicalCondition", label: t("submissions.condition"), type: "text", required: true },
            { name: "accessories", label: t("submissions.accessories"), type: "text" },
            { name: "preferredLocale", label: t("fields.language"), type: "select", options: SUPPORTED_LOCALES.map((l) => ({ value: l, label: LOCALE_NATIVE_NAMES[l] })) },
            { name: "notes", label: t("common.notes"), type: "text" },
            { name: "images", label: t("submissions.photos"), type: "files", folder: `dealers/${did}/submissions/${requestId}`, wide: true },
            { name: "voiceNote", label: t("submissions.voice"), type: "files", accept: "audio", maxFiles: 1, folder: `dealers/${did}/submissions/${requestId}`, wide: true },
            { name: "asDraft", label: t("dealerPortal.saveDraft"), type: "switch", wide: true },
          ]}
          transform={(i) => ({ ...i, voiceNote: Array.isArray(i.voiceNote) ? (i.voiceNote as string[])[0] : i.voiceNote })}
        />
      </CardContent></Card>
    </PortalPage>
  );
}

export function DealerSubmissions() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const subs = useSubmissions();
  return (
    <PortalPage title={t("nav.items.submissions")} actions={<Button asChild><Link href="/dealer/submit-laptop">{t("nav.items.submitLaptop")}</Link></Button>}>
      <LiveTable
        testId="dealer-submissions"
        state={subs}
        csvName="my-submissions"
        searchText={(s) => `${s.code} ${s.endCustomerName} ${s.laptop.brand} ${s.laptop.model} ${s.serviceCode ?? ""}`}
        onRowClick={(s) => router.push(`/dealer/submissions/${s.id}`)}
        empty={{ icon: LaptopIcon, title: t("submissions.empty") }}
        columns={[
          { id: "code", header: t("fields.submissionId"), cell: (s) => <span className="font-mono text-xs">{s.code}</span>, value: (s) => s.code, sortable: true },
          { id: "customer", header: t("submissions.endCustomer"), cell: (s) => s.endCustomerName, value: (s) => s.endCustomerName },
          { id: "laptop", header: t("fields.laptop"), cell: (s) => `${s.laptop.brand} ${s.laptop.model}`, value: (s) => s.laptop.model },
          { id: "service", header: t("fields.serviceId"), cell: (s) => s.serviceCode ?? "—", value: (s) => s.serviceCode ?? "" },
          { id: "status", header: t("common.status"), cell: (s) => (s.serviceStatus ? <ServiceStatusBadge status={s.serviceStatus} /> : <SubmissionStatusBadge status={s.status} />), value: (s) => s.serviceStatus ?? s.status },
          { id: "date", header: t("fields.created"), cell: (s) => (s.createdAt ? formatDate(s.createdAt.toDate(), locale) : ""), value: (s) => s.createdAt?.toMillis?.() ?? 0, sortable: true },
        ]}
      />
    </PortalPage>
  );
}

export function DealerSubmissionDetail({ submissionId }: { submissionId: string }) {
  const { t, locale } = useI18n();
  const { did } = useDealer();
  const sub = useLiveDoc<DealerSubmissionDoc>(did ? `dealerSubmissions/${submissionId}` : null, [did, submissionId]);
  const s = sub.data;
  const job = useLiveDoc<ServiceJobDoc>(s?.serviceId ? `serviceJobs/${s.serviceId}` : null, [s?.serviceId]);
  const timeline = useLiveCollection<TimelineEvent>(s?.serviceId ? `serviceJobs/${s.serviceId}/timeline` : null, [where("visibility", "==", "customer"), where("dealerId", "==", did ?? "-"), orderBy("at", "asc")], [s?.serviceId, did]);
  const estimates = useLiveCollection<EstimateDoc>(s?.serviceId ? "estimates" : null, [where("dealerId", "==", did ?? "-"), where("serviceId", "==", s?.serviceId ?? "-"), orderBy("version", "desc")], [s?.serviceId, did]);
  const decide = useCommand("recordCustomerApproval", { success: t("estimate.decisionRecorded") });
  if (!s) return <PortalPage title={t("nav.items.submissions")}><Card><EmptyState icon={LaptopIcon} title={sub.status === "loading" ? t("common.loading") : t("errors.recordNotFoundTitle")} /></Card></PortalPage>;
  const editable = s.status === "DRAFT" || s.status === "NEEDS_INFORMATION";
  return (
    <PortalPage title={`${s.code} · ${s.laptop.brand} ${s.laptop.model}`} description={s.endCustomerName} actions={
      <>
        <Button asChild variant="ghost"><Link href="/dealer/submissions"><ArrowLeftIcon /> {t("common.back")}</Link></Button>
        {editable ? (
          <ActionDialog command="updateDealerSubmission" title={s.status === "DRAFT" ? t("dealerPortal.editSubmit") : t("dealerPortal.respond")} triggerLabel={s.status === "DRAFT" ? t("dealerPortal.editSubmit") : t("dealerPortal.respond")} schema={S.updateDealerSubmissionSchema} extra={{ submissionId: s.id, submit: true }} success={t("dealerPortal.resubmitted")} initial={{ description: s.description, physicalCondition: s.physicalCondition, notes: s.notes ?? "" }} fields={[
            { name: "description", label: t("fields.description"), type: "textarea", required: true },
            { name: "physicalCondition", label: t("submissions.condition"), type: "text" },
            { name: "notes", label: t("common.notes"), type: "text" },
          ]} />
        ) : null}
        {["DRAFT", "SUBMITTED", "NEEDS_INFORMATION"].includes(s.status) ? <CommandButton command="reviewDealerSubmission" input={{ submissionId: s.id, action: "cancel" }} label={t("common.cancel")} success={t("common.saved")} variant="ghost" confirm={t("dealerPortal.cancelConfirm")} /> : null}
      </>
    }>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>{t("common.details")}</CardTitle><SubmissionStatusBadge status={s.status} /></CardHeader>
          <CardContent>
            <DetailList items={[
              { label: t("submissions.endCustomer"), value: `${s.endCustomerName} · ${formatPhone(s.endCustomerPhone)}` },
              { label: t("fields.category"), value: t(`categories.${s.problemCategory}`) },
              { label: t("fields.description"), value: s.description },
              { label: t("submissions.condition"), value: s.physicalCondition },
              { label: t("submissions.reviewNote"), value: s.reviewNote ?? "—" },
              { label: t("submissions.dealerPrice"), value: s.dealerPricePaise !== null ? <Money paise={s.dealerPricePaise} /> : "—" },
              { label: t("fields.serviceId"), value: s.serviceCode ?? "—" },
            ]} />
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>{t("dealerPortal.progress")}</CardTitle>{job.data ? <ServiceStatusBadge status={job.data.status} /> : null}</CardHeader>
          <CardContent className="space-y-4">
            {!s.serviceId ? <EmptyState size="compact" icon={LaptopIcon} title={t("dealerPortal.notConverted")} /> : <Timeline events={timeline.data ?? []} />}
            {job.data?.finance.invoiceId ? <Button asChild variant="outline" size="sm"><a href={`/api/invoices/${job.data.finance.invoiceId}`} target="_blank" rel="noreferrer"><FileDownIcon /> {job.data.finance.invoiceCode}</a></Button> : null}
          </CardContent>
        </Card>
      </div>
      {(estimates.data ?? []).map((e) => (
        <EstimateCard key={e.id} estimate={e} actions={e.status === "PUBLISHED" && job.data?.currentEstimateId === e.id ? (
          <div className="flex gap-2">
            <Button size="sm" disabled={decide.pending} onClick={() => decide.run({ estimateId: e.id, version: e.version, decision: "approve" })}>{t("estimate.approve")}</Button>
            <Button size="sm" variant="outline" disabled={decide.pending} onClick={() => decide.run({ estimateId: e.id, version: e.version, decision: "reject" })}>{t("estimate.reject")}</Button>
          </div>
        ) : null} />
      ))}
      <p className="text-xs text-muted-foreground">{t("dealerPortal.updated", { date: s.updatedAt ? formatDateTime(s.updatedAt.toDate(), locale) : "" })}</p>
    </PortalPage>
  );
}

export function DealerLedger({ type }: { type: DealerTxnType }) {
  const { t, locale } = useI18n();
  const { did } = useDealer();
  const dealer = useLiveDoc<DealerProfile>(did ? `dealerProfiles/${did}` : null, [did]);
  const txns = useLiveCollection<DealerTransactionDoc>(did ? "dealerTransactions" : null, [where("dealerId", "==", did ?? "-"), where("type", "==", type), orderBy("createdAt", "desc")], [did, type]);
  const title = { CHARGE: "nav.items.charges", PAYMENT: "nav.items.payments", SETTLEMENT: "nav.items.settlements", ADJUSTMENT: "ledger.types.ADJUSTMENT", REFUND: "ledger.types.REFUND" } as const;
  return (
    <PortalPage title={t(title[type])} description={t("dealerPortal.ledgerHint")}>
      <StatCard label={t("dealers.balance")} value={<Money paise={dealer.data?.balancePaise ?? 0} />} icon={WalletIcon} tone="amber" className="max-w-sm" />
      <LiveTable
        state={txns}
        csvName={`statement-${type.toLowerCase()}`}
        searchText={(x) => `${x.reference ?? ""} ${x.notes ?? ""}`}
        empty={{ icon: ReceiptIcon, title: t("dealers.noLedger") }}
        columns={[
          { id: "date", header: t("fields.date"), cell: (x) => (x.createdAt ? formatDateTime(x.createdAt.toDate(), locale) : ""), value: (x) => x.createdAt?.toMillis?.() ?? 0, sortable: true },
          { id: "ref", header: t("payments.reference"), cell: (x) => x.reference ?? "—", value: (x) => x.reference ?? "" },
          { id: "notes", header: t("common.notes"), cell: (x) => x.notes ?? "", value: (x) => x.notes ?? "" },
          { id: "amount", header: t("payments.amount"), cell: (x) => <Money paise={x.amountPaise} />, value: (x) => x.amountPaise / 100, sortable: true },
          { id: "after", header: t("dealers.balanceAfter"), cell: (x) => <Money paise={x.balanceAfterPaise} />, value: (x) => x.balanceAfterPaise / 100 },
        ]}
      />
    </PortalPage>
  );
}

export function DealerProfilePage() {
  const { t } = useI18n();
  const { did } = useDealer();
  const dealer = useLiveDoc<DealerProfile>(did ? `dealerProfiles/${did}` : null, [did]);
  const d = dealer.data;
  return (
    <SelfProfile extra={d ? (
      <Card className="lg:col-span-2">
        <CardHeader><CardTitle>{t("dealers.profile")}</CardTitle></CardHeader>
        <CardContent>
          <DetailList items={[
            { label: t("fields.dealerId"), value: d.code },
            { label: t("dealers.business"), value: d.businessName },
            { label: t("dealers.owner"), value: d.ownerName },
            { label: t("common.phone"), value: formatPhone(d.phone) },
            { label: t("common.email"), value: d.email },
            { label: t("common.address"), value: `${d.address}, ${d.city}` },
          ]} />
          <p className="mt-3 text-xs text-muted-foreground">{t("dealerPortal.profileNote")}</p>
        </CardContent>
      </Card>
    ) : null} />
  );
}
