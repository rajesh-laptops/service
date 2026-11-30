"use client";

import { COLLECTION_STATUSES, isServiceActive } from "@lsc/business-rules";
import { SUPPORTED_LOCALES, TIME_SLOTS } from "@lsc/constants";
import type { BookingDoc, CustomerProfile, EstimateDoc, InvoiceDoc, PaymentDoc, ServiceJobDoc, TimelineEvent } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy, where } from "firebase/firestore";
import { ArrowLeftIcon, CalendarCheck2Icon, ClipboardCheckIcon, FileDownIcon, HistoryIcon, LaptopIcon, PackageCheckIcon, ReceiptIcon, ShieldCheckIcon, WalletIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ActionDialog } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { SchemaForm } from "@/components/app/schema-form";
import { Timeline } from "@/components/app/timeline";
import { StatCard } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/feedback/empty-state";
import { BookingStatusBadge, ServiceStatusBadge } from "@/components/feedback/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/auth-provider";
import { EstimateCard } from "@/features/services/job-workspace";
import { useCommand } from "@/hooks/use-command";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/provider";
import { formatDate, formatDateTime } from "@/lib/utils/format";

/** Every customer query carries the ownership constraints the security rules require. */
function useCid() {
  const { profile } = useAuth();
  return profile?.customerId ?? null;
}
function useMyServices() {
  const cid = useCid();
  return useLiveCollection<ServiceJobDoc>(cid ? "serviceJobs" : null, [where("customerId", "==", cid ?? "-"), where("dealerId", "==", null), orderBy("createdAt", "desc")], [cid]);
}
function useMyEstimates(status?: string) {
  const cid = useCid();
  return useLiveCollection<EstimateDoc>(cid ? "estimates" : null, [where("customerId", "==", cid ?? "-"), where("dealerId", "==", null), ...(status ? [where("status", "==", status)] : []), orderBy("createdAt", "desc")], [cid, status]);
}
function useMyBookings() {
  const cid = useCid();
  return useLiveCollection<BookingDoc>(cid ? "bookings" : null, [where("customerId", "==", cid ?? "-"), orderBy("createdAt", "desc")], [cid]);
}

function DecisionButtons({ e }: { e: EstimateDoc & { id: string } }) {
  const { t } = useI18n();
  const { run, pending } = useCommand("recordCustomerApproval", { success: t("estimate.decisionRecorded") });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" disabled={pending} data-testid="approve-estimate" onClick={() => run({ estimateId: e.id, version: e.version, decision: "approve" })}>{t("estimate.approve")}</Button>
      <Button size="sm" variant="outline" disabled={pending} data-testid="reject-estimate" onClick={() => { if (window.confirm(t("estimate.rejectConfirm"))) void run({ estimateId: e.id, version: e.version, decision: "reject" }); }}>{t("estimate.reject")}</Button>
      <span className="text-xs text-muted-foreground">{t("estimate.exactVersion", { version: e.version })}</span>
    </div>
  );
}

export function CustomerDashboard() {
  const { t } = useI18n();
  const { profile } = useAuth();
  const services = useMyServices();
  const approvals = useMyEstimates("PUBLISHED");
  const bookings = useMyBookings();
  const list = services.data ?? [];
  const active = list.filter((s) => isServiceActive(s.status));
  const ready = list.filter((s) => COLLECTION_STATUSES.includes(s.status));
  const due = list.reduce((a, s) => a + Math.max(0, s.finance.chargesTotalPaise - s.finance.netPaidPaise), 0);
  const upcoming = (bookings.data ?? []).filter((b) => ["NEW", "CONFIRMED", "RESCHEDULED", "RESCHEDULE_REQUESTED"].includes(b.status));
  return (
    <PortalPage title={t("customerPortal.welcome", { name: profile?.displayName ?? "" })} description={t("customerPortal.subtitle")} actions={<Button asChild><Link href="/book-repair">{t("customerPortal.book")}</Link></Button>}>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard testId="cust-active" label={t("customerPortal.active")} value={active.length} icon={LaptopIcon} tone="blue" />
        <StatCard label={t("customerPortal.approvals")} value={(approvals.data ?? []).length} icon={ClipboardCheckIcon} tone="amber" />
        <StatCard label={t("customerPortal.ready")} value={ready.length} icon={PackageCheckIcon} tone="green" />
        <StatCard label={t("customerPortal.due")} value={<Money paise={due} />} icon={WalletIcon} tone="navy" />
      </section>
      {(approvals.data ?? []).map((e) => <EstimateCard key={e.id} estimate={e} actions={<DecisionButtons e={e} />} />)}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t("customerPortal.myRepairs")}</CardTitle></CardHeader>
          <CardContent>
            {active.length + ready.length === 0 ? <EmptyState size="compact" icon={LaptopIcon} title={t("customerPortal.noRepairs")} /> : (
              <ul className="divide-y divide-border">{[...ready, ...active].map((s) => (
                <li key={s.id}><Link href={`/customer/services/${s.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:opacity-80"><span className="font-mono text-xs">{s.code}</span><span className="flex-1 truncate">{s.laptop.brand} {s.laptop.model}</span><ServiceStatusBadge status={s.status} /></Link></li>
              ))}</ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("customerPortal.upcoming")}</CardTitle></CardHeader>
          <CardContent>
            {upcoming.length === 0 ? <EmptyState size="compact" icon={CalendarCheck2Icon} title={t("dashboard.noUpcoming")} /> : (
              <ul className="divide-y divide-border">{upcoming.map((b) => <li key={b.id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span className="font-mono text-xs">{b.code}</span><span className="flex-1">{b.preferredDate} · {b.preferredSlot}</span><BookingStatusBadge status={b.status} /></li>)}</ul>
            )}
          </CardContent>
        </Card>
      </div>
    </PortalPage>
  );
}

export function CustomerBookings() {
  const { t, locale } = useI18n();
  const state = useMyBookings();
  return (
    <PortalPage title={t("nav.items.bookings")} actions={<Button asChild><Link href="/book-repair">{t("customerPortal.book")}</Link></Button>}>
      <LiveTable
        testId="customer-bookings"
        state={state}
        searchText={(b) => `${b.code} ${b.laptop.brand} ${b.laptop.model}`}
        empty={{ icon: CalendarCheck2Icon, title: t("bookings.empty") }}
        columns={[
          { id: "code", header: t("fields.bookingId"), cell: (b) => <span className="font-mono text-xs">{b.code}</span>, value: (b) => b.code, sortable: true },
          { id: "laptop", header: t("fields.laptop"), cell: (b) => `${b.laptop.brand} ${b.laptop.model}`, value: (b) => b.laptop.model },
          { id: "slot", header: t("fields.appointment"), cell: (b) => `${formatDate(`${b.preferredDate}T12:00:00+05:30`, locale)} · ${b.preferredSlot}`, value: (b) => `${b.preferredDate} ${b.preferredSlot}`, sortable: true },
          { id: "status", header: t("common.status"), cell: (b) => <BookingStatusBadge status={b.status} />, value: (b) => b.status },
          { id: "actions", header: t("common.actions"), cell: (b) => ["NEW", "CONFIRMED", "RESCHEDULED"].includes(b.status) ? (
            <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
              <ActionDialog command="requestBookingReschedule" title={t("bookings.requestReschedule")} triggerLabel={t("bookings.requestReschedule")} triggerVariant="ghost" schema={S.rescheduleBookingSchema} extra={{ bookingId: b.id }} success={t("bookings.toasts.rescheduleRequested")} initial={{ preferredDate: b.preferredDate, preferredSlot: b.preferredSlot }} fields={[
                { name: "preferredDate", label: t("fields.date"), type: "date", required: true },
                { name: "preferredSlot", label: t("fields.slot"), type: "select", required: true, options: TIME_SLOTS.map((s) => ({ value: s, label: s })) },
                { name: "reason", label: t("common.reason"), type: "text", required: true },
              ]} />
              <ActionDialog command="cancelBooking" title={t("bookings.cancel")} triggerLabel={t("bookings.cancel")} triggerVariant="ghost" schema={S.reasonedBookingSchema} extra={{ bookingId: b.id }} success={t("bookings.toasts.cancelled")} fields={[{ name: "reason", label: t("common.reason"), type: "text", required: true }]} />
            </div>
          ) : null },
        ]}
      />
    </PortalPage>
  );
}

export function CustomerServices({ history = false }: { history?: boolean }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const state = useMyServices();
  const filtered = history && state.data ? { ...state, data: state.data.filter((s) => ["DELIVERED", "WARRANTY_ACTIVE", "CLOSED", "CANCELLED"].includes(s.status)) } : state;
  return (
    <PortalPage title={history ? t("nav.items.serviceHistory") : t("nav.items.services")} description={history ? t("customerPortal.historyHint") : t("customerPortal.servicesHint")}>
      <LiveTable
        testId="customer-services"
        state={filtered as typeof state}
        searchText={(s) => `${s.code} ${s.laptop.brand} ${s.laptop.model}`}
        onRowClick={(s) => router.push(`/customer/services/${s.id}`)}
        empty={{ icon: history ? HistoryIcon : LaptopIcon, title: t("customerPortal.noRepairs") }}
        columns={[
          { id: "code", header: t("fields.serviceId"), cell: (s) => <span className="font-mono text-xs">{s.code}</span>, value: (s) => s.code, sortable: true },
          { id: "laptop", header: t("fields.laptop"), cell: (s) => `${s.laptop.brand} ${s.laptop.model}`, value: (s) => s.laptop.model },
          { id: "status", header: t("common.status"), cell: (s) => <ServiceStatusBadge status={s.status} />, value: (s) => s.status },
          { id: "received", header: t("customerPortal.received"), cell: (s) => (s.receivedAt ? formatDate(s.receivedAt.toDate(), locale) : "—"), value: (s) => s.receivedAt?.toMillis?.() ?? 0, sortable: true },
          { id: "balance", header: t("finance.balance"), cell: (s) => <Money paise={Math.max(0, s.finance.chargesTotalPaise - s.finance.netPaidPaise)} />, value: (s) => (s.finance.chargesTotalPaise - s.finance.netPaidPaise) / 100 },
        ]}
      />
    </PortalPage>
  );
}

export function CustomerServiceDetail({ serviceId }: { serviceId: string }) {
  const { t, locale } = useI18n();
  const cid = useCid();
  const job = useLiveDoc<ServiceJobDoc>(cid ? `serviceJobs/${serviceId}` : null, [cid, serviceId]);
  const timeline = useLiveCollection<TimelineEvent>(cid ? `serviceJobs/${serviceId}/timeline` : null, [where("visibility", "==", "customer"), where("customerId", "==", cid ?? "-"), where("dealerId", "==", null), orderBy("at", "asc")], [cid, serviceId]);
  const estimates = useLiveCollection<EstimateDoc>(cid ? "estimates" : null, [where("customerId", "==", cid ?? "-"), where("dealerId", "==", null), where("serviceId", "==", serviceId), orderBy("version", "desc")], [cid, serviceId]);
  const payments = useLiveCollection<PaymentDoc>(cid ? "payments" : null, [where("customerId", "==", cid ?? "-"), where("dealerId", "==", null), where("serviceId", "==", serviceId), orderBy("createdAt", "asc")], [cid, serviceId]);
  const j = job.data;
  if (!j) return <PortalPage title={t("nav.items.services")}><Card><EmptyState icon={LaptopIcon} title={job.status === "loading" ? t("common.loading") : t("errors.recordNotFoundTitle")} /></Card></PortalPage>;
  const balance = Math.max(0, j.finance.chargesTotalPaise - j.finance.netPaidPaise);
  return (
    <PortalPage title={<span className="font-mono">{j.code}</span>} description={`${j.laptop.brand} ${j.laptop.model}`} actions={<Button asChild variant="ghost"><Link href="/customer/services"><ArrowLeftIcon /> {t("common.back")}</Link></Button>}>
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <span data-testid="customer-job-status"><ServiceStatusBadge status={j.status} /></span>
            <p className="text-sm text-muted-foreground">{j.problemDescription}</p>
            <p className="text-xs text-muted-foreground">{t("customerPortal.received")}: {j.receivedAt ? formatDateTime(j.receivedAt.toDate(), locale) : "—"}</p>
          </div>
          <dl className="grid grid-cols-3 gap-4 text-right text-sm">
            <div><dt className="text-xs text-muted-foreground">{t("finance.charges")}</dt><dd className="font-semibold"><Money paise={j.finance.chargesTotalPaise} /></dd></div>
            <div><dt className="text-xs text-muted-foreground">{t("finance.paid")}</dt><dd className="font-semibold"><Money paise={j.finance.netPaidPaise} /></dd></div>
            <div><dt className="text-xs text-muted-foreground">{t("finance.balance")}</dt><dd className="font-semibold"><Money paise={balance} /></dd></div>
          </dl>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {j.finance.invoiceId ? <Button asChild variant="outline" size="sm"><a href={`/api/invoices/${j.finance.invoiceId}`} target="_blank" rel="noreferrer"><FileDownIcon /> {t("customerPortal.invoice")} {j.finance.invoiceCode}</a></Button> : null}
          {j.warranty?.until ? <span className="inline-flex items-center gap-1.5 rounded-md bg-success-soft px-3 py-1.5 text-xs text-success-soft-foreground"><ShieldCheckIcon className="size-4" /> {t("customerPortal.warranty", { date: formatDate(j.warranty.until.toDate(), locale) })}</span> : null}
          {COLLECTION_STATUSES.includes(j.status) && balance > 0 ? <span className="text-xs text-muted-foreground">{t("customerPortal.payAtCounter")}</span> : null}
        </div>
      </Card>
      {(estimates.data ?? []).map((e) => <EstimateCard key={e.id} estimate={e} actions={e.status === "PUBLISHED" && j.currentEstimateId === e.id && j.status === "AWAITING_CUSTOMER_APPROVAL" ? <DecisionButtons e={e} /> : null} />)}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader><CardTitle>{t("job.tabs.timeline")}</CardTitle></CardHeader><CardContent><Timeline events={timeline.data ?? []} /></CardContent></Card>
        <Card>
          <CardHeader><CardTitle>{t("nav.items.payments")}</CardTitle></CardHeader>
          <CardContent>
            {(payments.data ?? []).length === 0 ? <EmptyState size="compact" icon={WalletIcon} title={t("payments.none")} /> : (
              <ul className="space-y-2 text-sm">{(payments.data ?? []).map((p) => <li key={p.id} className="flex justify-between"><span>{t(`payments.types.${p.type}`)} · {t(`payments.methods.${p.method}`)}</span><Money paise={p.amountPaise} /></li>)}</ul>
            )}
          </CardContent>
        </Card>
      </div>
    </PortalPage>
  );
}

export function CustomerApprovals() {
  const { t } = useI18n();
  const state = useMyEstimates("PUBLISHED");
  return (
    <PortalPage title={t("nav.items.approvals")} description={t("customerPortal.approvalsHint")}>
      {(state.data ?? []).length === 0 ? <Card><EmptyState icon={ClipboardCheckIcon} title={state.status === "loading" ? t("common.loading") : t("customerPortal.noApprovals")} /></Card> : null}
      {(state.data ?? []).map((e) => <EstimateCard key={e.id} estimate={e} actions={<DecisionButtons e={e} />} />)}
    </PortalPage>
  );
}

export function CustomerPayments() {
  const { t, locale } = useI18n();
  const cid = useCid();
  const state = useLiveCollection<PaymentDoc>(cid ? "payments" : null, [where("customerId", "==", cid ?? "-"), where("dealerId", "==", null), orderBy("createdAt", "desc")], [cid]);
  return (
    <PortalPage title={t("nav.items.payments")}>
      <LiveTable state={state} searchText={(p) => `${p.code} ${p.serviceCode}`} empty={{ icon: WalletIcon, title: t("payments.none") }} columns={[
        { id: "code", header: t("fields.paymentId"), cell: (p) => <span className="font-mono text-xs">{p.code}</span>, value: (p) => p.code },
        { id: "service", header: t("fields.serviceId"), cell: (p) => <span className="font-mono text-xs">{p.serviceCode}</span>, value: (p) => p.serviceCode },
        { id: "type", header: t("fields.type"), cell: (p) => t(`payments.types.${p.type}`), value: (p) => p.type },
        { id: "method", header: t("payments.method"), cell: (p) => t(`payments.methods.${p.method}`), value: (p) => p.method },
        { id: "amount", header: t("payments.amount"), cell: (p) => <Money paise={p.amountPaise} />, value: (p) => p.amountPaise / 100, sortable: true },
        { id: "date", header: t("fields.date"), cell: (p) => (p.createdAt ? formatDateTime(p.createdAt.toDate(), locale) : ""), value: (p) => p.createdAt?.toMillis?.() ?? 0, sortable: true },
      ]} />
    </PortalPage>
  );
}

export function CustomerInvoices() {
  const { t, locale } = useI18n();
  const cid = useCid();
  const state = useLiveCollection<InvoiceDoc>(cid ? "invoices" : null, [where("customerId", "==", cid ?? "-"), where("dealerId", "==", null), orderBy("createdAt", "desc")], [cid]);
  return (
    <PortalPage title={t("nav.items.invoices")}>
      <LiveTable state={state} searchText={(i) => `${i.code} ${i.serviceCode}`} empty={{ icon: ReceiptIcon, title: t("invoices.none") }} columns={[
        { id: "code", header: t("fields.invoiceId"), cell: (i) => <span className="font-mono text-xs">{i.code}</span>, value: (i) => i.code },
        { id: "service", header: t("fields.serviceId"), cell: (i) => <span className="font-mono text-xs">{i.serviceCode}</span>, value: (i) => i.serviceCode },
        { id: "total", header: t("estimate.total"), cell: (i) => <Money paise={i.totalPaise} />, value: (i) => i.totalPaise / 100 },
        { id: "date", header: t("fields.date"), cell: (i) => (i.issuedAt ? formatDate(i.issuedAt.toDate(), locale) : ""), value: (i) => i.issuedAt?.toMillis?.() ?? 0, sortable: true },
        { id: "pdf", header: t("invoices.pdf"), cell: (i) => <Button asChild size="sm" variant="ghost"><a href={`/api/invoices/${i.id}`} target="_blank" rel="noreferrer"><FileDownIcon /> PDF</a></Button> },
      ]} />
    </PortalPage>
  );
}

export function CustomerProfilePage() {
  const { t } = useI18n();
  const { profile, refreshProfile } = useAuth();
  const cid = useCid();
  const c = useLiveDoc<CustomerProfile>(cid ? `customerProfiles/${cid}` : null, [cid]);
  const { run } = useCommand("updateMyProfile", { success: t("common.saved") });
  if (!profile || !c.data) return <PortalPage title={t("nav.items.profile")}><Card><CardContent>{t("common.loading")}</CardContent></Card></PortalPage>;
  return (
    <PortalPage title={t("nav.items.profile")} description={profile.phone ?? ""}>
      <Card className="max-w-2xl">
        <CardContent>
          <SchemaForm testId="customer-profile" schema={S.updateMyProfileSchema} submitLabel={t("common.saveChanges")}
            initial={{ displayName: c.data.name, email: c.data.email ?? "", preferredLocale: c.data.preferredLocale, whatsappConsent: c.data.whatsapp?.consent === "granted" && !c.data.whatsapp?.optedOut }}
            onSubmit={async (input) => { const r = await run(input); if (r.ok) await refreshProfile(); }}
            fields={[
              { name: "displayName", label: t("common.name"), type: "text", required: true },
              { name: "email", label: t("common.email"), type: "email" },
              { name: "preferredLocale", label: t("fields.language"), type: "select", options: SUPPORTED_LOCALES.map((l) => ({ value: l, label: LOCALE_NATIVE_NAMES[l] })) },
              { name: "whatsappConsent", label: t("customerPortal.whatsappUpdates"), type: "switch", description: t("customerPortal.whatsappHint") },
            ]} />
        </CardContent>
      </Card>
    </PortalPage>
  );
}
