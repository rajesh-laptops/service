"use client";

import { BOOKING_STATUSES, ESTIMATE_STATUSES, LAPTOP_BRANDS, PROBLEM_CATEGORIES, SERVICE_STATUSES, SUPPORTED_LOCALES, TIME_SLOTS } from "@lsc/constants";
import type { BookingDoc, CustomerProfile, EstimateDoc, InvoiceDoc, PaymentDoc, ServiceJobDoc, StaffProfile } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy, where } from "firebase/firestore";
import { CalendarCheck2Icon, ChevronLeftIcon, ChevronRightIcon, ClipboardListIcon, FileTextIcon, LaptopIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { DetailDrawer, DetailList, DetailSection } from "@/components/dialogs/detail-drawer";
import { EmptyState } from "@/components/feedback/empty-state";
import { BookingStatusBadge, EstimateStatusBadge, ServiceStatusBadge } from "@/components/feedback/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/auth-provider";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDate, formatDateTime, formatPhone, toBusinessDateKey } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

type WithId<T> = T & { id: string };

export function useReady() {
  const { profile } = useAuth();
  const has = (p: string) => profile?.role === "admin" || (profile?.role === "staff" && profile.permissions.includes(p as never));
  return { ready: !!profile, profile, has };
}

export function useOptions() {
  const { t } = useI18n();
  return {
    categories: PROBLEM_CATEGORIES.map((c) => ({ value: c, label: t(`categories.${c}`) })),
    brands: LAPTOP_BRANDS.map((b) => ({ value: b, label: b })),
    slots: TIME_SLOTS.map((s) => ({ value: s, label: s })),
    locales: SUPPORTED_LOCALES.map((l) => ({ value: l, label: LOCALE_NATIVE_NAMES[l] })),
  };
}

/* ================================ bookings ================================= */

function BookingDrawer({ booking, onClose }: { booking: WithId<BookingDoc> | null; onClose: () => void }) {
  const { t } = useI18n();
  const { ready, has } = useReady();
  const o = useOptions();
  const canEdit = has("bookings.update");
  const canReadStaff = canEdit || has("services.assign") || has("staff.view");
  const events = useLiveCollection<{ message: string; actor: { name: string }; at?: { toDate(): Date }; internal: boolean }>(ready && booking ? `bookings/${booking.id}/events` : null, [orderBy("at", "asc")], [ready, booking?.id]);
  const staff = useLiveCollection<StaffProfile>(ready && booking && canReadStaff ? "staffProfiles" : null, [], [ready, !!booking, canReadStaff]);
  if (!booking) return null;
  const b = booking;
  const staffOptions = (staff.data ?? []).filter((s) => s.status === "active").map((s) => ({ value: s.id, label: s.name }));
  const open = ["NEW", "CONFIRMED", "RESCHEDULED", "RESCHEDULE_REQUESTED"].includes(b.status);
  return (
    <DetailDrawer open onOpenChange={(v) => !v && onClose()} title={`${b.code} · ${b.customerName}`} description={`${b.preferredDate} · ${b.preferredSlot}`} testId="booking-drawer">
      <BookingStatusBadge status={b.status} />
      {canEdit ? (
        <div className="flex flex-wrap gap-2" data-testid="booking-actions">
          {["NEW", "RESCHEDULED"].includes(b.status) ? <CommandButton command="confirmBooking" input={{ bookingId: b.id }} label={t("bookings.confirm")} success={t("bookings.toasts.confirmed")} variant="default" testId="booking-confirm" /> : null}
          {open ? (
            <>
              <ActionDialog command="rescheduleBooking" title={t("bookings.reschedule")} triggerLabel={t("bookings.reschedule")} triggerVariant="outline" schema={S.rescheduleBookingSchema} extra={{ bookingId: b.id }} success={t("bookings.toasts.rescheduled")} initial={{ preferredDate: b.preferredDate, preferredSlot: b.preferredSlot }} fields={[
                { name: "preferredDate", label: t("fields.date"), type: "date", required: true },
                { name: "preferredSlot", label: t("fields.slot"), type: "select", options: o.slots, required: true },
                { name: "reason", label: t("common.reason"), type: "text", required: true },
              ]} />
              <ActionDialog command="convertBookingToService" title={t("bookings.convert")} description={t("bookings.convertHint")} triggerLabel={t("bookings.convert")} triggerTestId="booking-convert" submitLabel={t("bookings.convert")} schema={S.convertBookingSchema} extra={{ bookingId: b.id }} success={(d: { code: string }) => t("bookings.toasts.converted", { code: d.code })} fields={[{ name: "assignedStaffId", label: t("fields.technician"), type: "select", options: staffOptions }]} />
              <ActionDialog command="cancelBooking" title={t("bookings.cancel")} triggerLabel={t("bookings.cancel")} triggerVariant="ghost" schema={S.reasonedBookingSchema} extra={{ bookingId: b.id }} success={t("bookings.toasts.cancelled")} fields={[{ name: "reason", label: t("common.reason"), type: "text", required: true }]} />
              <ActionDialog command="rejectBooking" title={t("bookings.reject")} triggerLabel={t("bookings.reject")} triggerVariant="ghost" schema={S.reasonedBookingSchema} extra={{ bookingId: b.id }} success={t("bookings.toasts.rejected")} fields={[{ name: "reason", label: t("common.reason"), type: "text", required: true }]} />
            </>
          ) : null}
          {["CUSTOMER_CANCELLED", "REJECTED"].includes(b.status) && has("users.manage") ? (
            <ActionDialog command="restoreBooking" title={t("bookings.restore")} description={t("bookings.restoreHint")} triggerLabel={t("bookings.restore")} triggerVariant="outline" schema={S.reasonedBookingSchema} extra={{ bookingId: b.id }} success={t("bookings.toasts.restored")} fields={[{ name: "reason", label: t("common.reason"), type: "text", required: true }]} />
          ) : null}
          <ActionDialog command="updateBooking" title={t("bookings.assignNote")} triggerLabel={t("bookings.assignNote")} triggerVariant="ghost" schema={S.updateBookingSchema} extra={{ bookingId: b.id }} success={t("common.saved")} fields={[{ name: "assignedStaffId", label: t("fields.staff"), type: "select", options: staffOptions }, { name: "internalNote", label: t("bookings.internalNote"), type: "textarea" }]} />
        </div>
      ) : null}
      {b.serviceId ? (
        <Button asChild variant="outline" size="sm"><Link href={`/admin/services/${b.serviceId}`}>{t("bookings.openService", { code: b.serviceCode ?? "" })}</Link></Button>
      ) : null}
      <DetailSection title={t("bookings.customer")}>
        <DetailList items={[
          { label: t("track.repairId"), value: <span className="font-mono font-semibold">{b.repairId ?? "—"}</span> },
          { label: t("common.name"), value: b.customerName },
          { label: t("common.phone"), value: formatPhone(b.customerPhone) },
          { label: t("common.email"), value: b.customerEmail ?? "—" },
          { label: t("fields.language"), value: LOCALE_NATIVE_NAMES[b.preferredLocale] },
          { label: t("fields.whatsappConsent"), value: b.whatsappConsent ? t("common.yes") : t("common.no") },
        ]} />
      </DetailSection>
      <DetailSection title={t("bookings.laptop")}>
        <DetailList items={[
          { label: t("fields.laptop"), value: `${b.laptop.brand} ${b.laptop.model}` },
          { label: t("fields.serialNumber"), value: b.laptop.serialNumber ?? "—" },
          { label: t("fields.category"), value: t(`categories.${b.problemCategory}`) },
          { label: t("fields.description"), value: b.description },
          { label: t("common.notes"), value: b.notes ?? "—" },
          { label: t("bookings.photos"), value: String(b.images?.length ?? 0) },
        ]} />
      </DetailSection>
      <DetailSection title={t("bookings.history")}>
        <ul className="space-y-2">
          {(events.data ?? []).map((e) => (
            <li key={e.id} className="text-[13px]">
              <p>{e.message}{e.internal ? <Badge tone="outline" className="ml-2">{t("timeline.internal")}</Badge> : null}</p>
              <p className="text-xs text-muted-foreground">{e.actor?.name} · {e.at ? formatDateTime(e.at.toDate()) : ""}</p>
            </li>
          ))}
        </ul>
      </DetailSection>
    </DetailDrawer>
  );
}

export function AdminBookings() {
  const { t, locale } = useI18n();
  const { ready } = useReady();
  const params = useSearchParams();
  const state = useLiveCollection<BookingDoc>(ready ? "bookings" : null, [orderBy("createdAt", "desc")], [ready]);
  const [selectedId, setSelectedId] = useState<string | null>(params.get("id"));
  const selected = (state.data ?? []).find((b) => b.id === selectedId) ?? null;
  return (
    <PortalPage title={t("nav.items.bookings")} description={t("bookings.description")} actions={<Button asChild><Link href="/slot">{t("bookings.newBooking")}</Link></Button>}>
      <LiveTable
        testId="bookings-table"
        state={state}
        csvName="bookings"
        initialSort={{ id: "created", desc: true }}
        searchText={(b) => `${b.code} ${b.repairId ?? ""} ${b.customerName} ${b.customerPhone} ${b.laptop.brand} ${b.laptop.model}`}
        searchPlaceholder={t("bookings.search")}
        statusFilter={{ label: t("common.status"), options: BOOKING_STATUSES.map((s) => ({ value: s, label: t(`status.booking.${s}`) })), get: (b) => b.status }}
        onRowClick={(b) => setSelectedId(b.id)}
        empty={{ icon: CalendarCheck2Icon, title: t("bookings.empty") }}
        columns={[
          {
            id: "code",
            header: t("fields.bookingId"),
            cell: (b) => (
              <div>
                <p className="font-mono text-xs font-medium">{b.code}</p>
                {b.repairId ? <p className="font-mono text-[11px] text-primary">{b.repairId}</p> : null}
              </div>
            ),
            value: (b) => b.code,
            sortable: true,
          },
          { id: "customer", header: t("fields.customer"), cell: (b) => <div><p className="font-medium">{b.customerName}</p><p className="text-xs text-muted-foreground">{formatPhone(b.customerPhone)}</p></div>, value: (b) => b.customerName, sortable: true },
          { id: "laptop", header: t("fields.laptop"), cell: (b) => `${b.laptop.brand} ${b.laptop.model}`, value: (b) => `${b.laptop.brand} ${b.laptop.model}` },
          { id: "category", header: t("fields.category"), cell: (b) => t(`categories.${b.problemCategory}`), value: (b) => b.problemCategory },
          { id: "slot", header: t("fields.appointment"), cell: (b) => `${formatDate(`${b.preferredDate}T12:00:00+05:30`, locale)} · ${b.preferredSlot}`, value: (b) => `${b.preferredDate} ${b.preferredSlot}`, sortable: true },
          { id: "status", header: t("common.status"), cell: (b) => <BookingStatusBadge status={b.status} />, value: (b) => b.status, sortable: true },
          { id: "created", header: t("fields.created"), cell: (b) => (b.createdAt ? formatDate(b.createdAt.toDate(), locale) : ""), value: (b) => b.createdAt?.toMillis?.() ?? 0, sortable: true },
        ]}
      />
      <BookingDrawer booking={selected} onClose={() => setSelectedId(null)} />
    </PortalPage>
  );
}

/* ================================ services ================================= */

export function WalkInDialog({
  defaultOpen = false,
  basePath = "/admin/services",
  triggerLabel,
  customer,
  triggerVariant,
}: {
  defaultOpen?: boolean;
  basePath?: string;
  triggerLabel?: string;
  /** Prefill an existing customer (matched by phone on the server, so the repair links to them). */
  customer?: { name: string; phone: string; email?: string | null; preferredLocale?: string; whatsappConsent?: boolean };
  triggerVariant?: "default" | "outline" | "ghost" | "secondary";
}) {
  const { t } = useI18n();
  const router = useRouter();
  const o = useOptions();
  const { ready, has } = useReady();
  const canReadStaff = has("services.assign") || has("staff.view") || has("bookings.update");
  const staff = useLiveCollection<StaffProfile>(ready && canReadStaff ? "staffProfiles" : null, [], [ready, canReadStaff]);
  const makeRequestId = () => (globalThis.crypto?.randomUUID?.() ?? String(Date.now())).replace(/-/g, "");
  const [requestId, setRequestId] = useState(makeRequestId);
  const cond = ["good", "minor_wear", "damaged", "not_working", "not_checked"].map((v) => ({ value: v, label: t(`intake.conditions.${v}` as TranslationKey) }));
  void defaultOpen;
  return (
    <ActionDialog
      command="createWalkInService"
      title={t("services.registerWalkIn")}
      description={t("services.walkInHint")}
      triggerLabel={triggerLabel ?? t("services.registerWalkIn")}
      triggerTestId="walk-in"
      triggerSize="default"
      wide
      schema={S.createWalkInServiceSchema}
      extra={{ clientRequestId: requestId }}
      success={(d: { code: string; serviceId: string }) => t("services.toasts.created", { code: d.code })}
      onDone={(d: { code: string; serviceId: string }) => {
        setRequestId(makeRequestId());
        router.push(`${basePath}/${d.serviceId}`);
      }}
      triggerVariant={triggerVariant}
      initial={{ ...(customer ? { "customer.name": customer.name, "customer.phone": customer.phone, ...(customer.email ? { "customer.email": customer.email } : {}), "customer.whatsappConsent": !!customer.whatsappConsent } : {}), "customer.preferredLocale": customer?.preferredLocale ?? "en", "intake.deviceCondition": "good", "intake.screenCondition": "good", "intake.bodyCondition": "good", "intake.keyboardCondition": "good", "intake.powerCondition": "powers_on" }}
      fields={[
        { name: "customer.name", label: t("fields.customerName"), type: "text", required: true },
        { name: "customer.phone", label: t("fields.mobile"), type: "phone", required: true },
        { name: "customer.email", label: t("common.email"), type: "email" },
        { name: "customer.preferredLocale", label: t("fields.language"), type: "select", options: o.locales, required: true },
        { name: "laptop.brand", label: t("fields.brand"), type: "select", options: o.brands, required: true },
        { name: "laptop.model", label: t("fields.model"), type: "text", required: true },
        { name: "laptop.serialNumber", label: t("fields.serialNumber"), type: "text" },
        { name: "problemCategory", label: t("fields.category"), type: "select", options: o.categories, required: true },
        { name: "problemDescription", label: t("fields.description"), type: "textarea", required: true, wide: true },
        { name: "intake.deviceCondition", label: t("intake.device"), type: "select", options: cond, required: true },
        { name: "intake.screenCondition", label: t("intake.screen"), type: "select", options: cond, required: true },
        { name: "intake.bodyCondition", label: t("intake.body"), type: "select", options: cond, required: true },
        { name: "intake.keyboardCondition", label: t("intake.keyboard"), type: "select", options: cond, required: true },
        { name: "intake.powerCondition", label: t("intake.power"), type: "select", required: true, options: ["powers_on", "no_power", "intermittent", "not_checked"].map((v) => ({ value: v, label: t(`intake.powerOptions.${v}` as TranslationKey) })) },
        { name: "intake.visibleDamage", label: t("intake.visibleDamage"), type: "text" },
        { name: "intake.chargerReceived", label: t("intake.charger"), type: "switch" },
        { name: "intake.bagReceived", label: t("intake.bag"), type: "switch" },
        { name: "intake.otherAccessories", label: t("intake.otherAccessories"), type: "text", wide: true },
        { name: "intake.customerReportedIssue", label: t("intake.reportedIssue"), type: "text", required: true, wide: true },
        { name: "intake.photos", label: t("intake.photos"), type: "files", folder: `customers/pending/${requestId}/intake`, wide: true },
        { name: "assignedTechnicianId", label: t("fields.technician"), type: "select", options: (staff.data ?? []).filter((s) => s.status === "active").map((s) => ({ value: s.id, label: s.name })) },
        { name: "customer.whatsappConsent", label: t("fields.whatsappConsent"), type: "switch" },
        { name: "intake.customerAcknowledged", label: t("intake.acknowledged"), type: "checkbox", wide: true },
      ]}
    />
  );
}

export function ServicesTable({ constraints, deps, basePath, title, description, actions, statuses }: { constraints: Parameters<typeof useLiveCollection>[1]; deps: readonly unknown[]; basePath: string; title: string; description?: string; actions?: React.ReactNode; statuses?: readonly string[] }) {
  const { t, locale } = useI18n();
  const { ready } = useReady();
  const router = useRouter();
  const state = useLiveCollection<ServiceJobDoc>(ready ? "serviceJobs" : null, constraints, [ready, ...deps]);
  const filtered = useMemo(() => (statuses && state.data ? { ...state, data: state.data.filter((j) => statuses.includes(j.status)) } : state), [state, statuses]) as typeof state;
  return (
    <PortalPage title={title} description={description} actions={actions}>
      <LiveTable
        testId="services-table"
        state={filtered}
        csvName="service-jobs"
        initialSort={{ id: "updated", desc: true }}
        searchText={(j) => `${j.code} ${j.repairId ?? ""} ${j.customerName} ${j.customerPhone} ${j.laptop.brand} ${j.laptop.model} ${j.laptop.serialNumber ?? ""}`}
        searchPlaceholder={t("services.search")}
        statusFilter={{ label: t("common.status"), options: (statuses ?? SERVICE_STATUSES).map((s) => ({ value: s, label: t(`status.service.${s}` as TranslationKey) })), get: (j) => j.status }}
        onRowClick={(j) => router.push(`${basePath}/${j.id}`)}
        empty={{ icon: ClipboardListIcon, title: t("services.empty") }}
        columns={[
          {
            id: "code",
            header: t("fields.serviceId"),
            cell: (j) => (
              <div>
                <p className="font-mono text-xs font-medium">{j.code}</p>
                {j.repairId ? <p className="font-mono text-[11px] text-primary">{j.repairId}</p> : null}
              </div>
            ),
            value: (j) => j.code,
            sortable: true,
          },
          { id: "customer", header: t("fields.customer"), cell: (j) => <div><p className="font-medium">{j.customerName}</p><p className="text-xs text-muted-foreground">{formatPhone(j.customerPhone)}</p></div>, value: (j) => j.customerName, sortable: true },
          { id: "laptop", header: t("fields.laptop"), cell: (j) => `${j.laptop.brand} ${j.laptop.model}`, value: (j) => `${j.laptop.brand} ${j.laptop.model}` },
          { id: "problem", header: t("fields.problem"), cell: (j) => <span className="block max-w-[220px] truncate">{j.problemDescription}</span>, value: (j) => j.problemDescription },
          { id: "tech", header: t("fields.technician"), cell: (j) => j.assignedTechnicianName ?? <span className="text-muted-foreground">{t("job.unassigned")}</span>, value: (j) => j.assignedTechnicianName ?? "", sortable: true },
          { id: "source", header: t("fields.source"), cell: (j) => t(`sources.${j.source.type}`), value: (j) => j.source.type },
          { id: "status", header: t("common.status"), cell: (j) => <ServiceStatusBadge status={j.status} />, value: (j) => j.status, sortable: true },
          { id: "updated", header: t("fields.updated"), cell: (j) => (j.updatedAt ? formatDate(j.updatedAt.toDate(), locale) : ""), value: (j) => j.updatedAt?.toMillis?.() ?? 0, sortable: true },
        ]}
      />
    </PortalPage>
  );
}

export function AdminServices() {
  const { t } = useI18n();
  const { has } = useReady();
  return <ServicesTable constraints={[orderBy("updatedAt", "desc")]} deps={[]} basePath="/admin/services" title={t("nav.items.services")} description={t("services.description")} actions={has("services.create") ? <WalkInDialog /> : null} />;
}

/* ================================ customers ================================ */

export function AdminCustomers() {
  const { t, locale } = useI18n();
  const { ready } = useReady();
  const router = useRouter();
  const state = useLiveCollection<CustomerProfile>(ready ? "customerProfiles" : null, [orderBy("createdAt", "desc")], [ready]);
  return (
    <PortalPage title={t("nav.items.customers")} description={t("customers.description")}>
      <LiveTable
        testId="customers-table"
        state={state}
        csvName="customers"
        searchText={(c) => `${c.code} ${c.name} ${c.phone} ${c.email ?? ""}`}
        searchPlaceholder={t("customers.search")}
        onRowClick={(c) => router.push(`/admin/customers/${c.id}`)}
        empty={{ icon: UsersIcon, title: t("customers.empty") }}
        columns={[
          { id: "code", header: t("fields.customerId"), cell: (c) => <span className="font-mono text-xs">{c.code}</span>, value: (c) => c.code, sortable: true },
          { id: "name", header: t("common.name"), cell: (c) => <span className="font-medium">{c.name}</span>, value: (c) => c.name, sortable: true },
          { id: "phone", header: t("common.phone"), cell: (c) => formatPhone(c.phone), value: (c) => c.phone },
          { id: "lang", header: t("fields.language"), cell: (c) => LOCALE_NATIVE_NAMES[c.preferredLocale] ?? c.preferredLocale, value: (c) => c.preferredLocale },
          { id: "consent", header: t("fields.whatsappConsent"), cell: (c) => <Badge tone={c.whatsapp?.optedOut ? "danger" : c.whatsapp?.consent === "granted" ? "success" : "neutral"}>{t(`consent.${c.whatsapp?.optedOut ? "optedOut" : (c.whatsapp?.consent ?? "unknown")}` as TranslationKey)}</Badge>, value: (c) => c.whatsapp?.consent ?? "" },
          { id: "services", header: t("customers.services"), cell: (c) => c.stats?.services ?? 0, value: (c) => c.stats?.services ?? 0, sortable: true },
          { id: "created", header: t("fields.created"), cell: (c) => (c.createdAt ? formatDate(c.createdAt.toDate(), locale) : ""), value: (c) => c.createdAt?.toMillis?.() ?? 0, sortable: true },
        ]}
      />
    </PortalPage>
  );
}

export function AdminCustomerDetail({ customerId }: { customerId: string }) {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const c = useLiveDoc<CustomerProfile>(ready ? `customerProfiles/${customerId}` : null, [ready, customerId]);
  const bookings = useLiveCollection<BookingDoc>(ready ? "bookings" : null, [where("customerId", "==", customerId), orderBy("createdAt", "desc")], [ready, customerId]);
  const services = useLiveCollection<ServiceJobDoc>(ready && has("services.viewAll") ? "serviceJobs" : null, [where("customerId", "==", customerId), orderBy("createdAt", "desc")], [ready, customerId]);
  const payments = useLiveCollection<PaymentDoc>(ready && has("payments.view") ? "payments" : null, [where("customerId", "==", customerId), orderBy("createdAt", "desc")], [ready, customerId]);
  const invoices = useLiveCollection<InvoiceDoc>(ready && has("invoices.view") ? "invoices" : null, [where("customerId", "==", customerId), orderBy("createdAt", "desc")], [ready, customerId]);
  if (!c.data) return <PortalPage title={t("customers.profile")}><Card><EmptyState icon={UsersIcon} title={c.status === "loading" ? t("common.loading") : t("errors.recordNotFoundTitle")} /></Card></PortalPage>;
  const p = c.data;
  return (
    <PortalPage title={p.name} description={`${p.code} · ${formatPhone(p.phone)}`} actions={<>
      {has("services.create") ? <WalkInDialog triggerLabel={t("customers.repairLaptop")} customer={{ name: p.name, phone: p.phone, email: p.email ?? null, preferredLocale: p.preferredLocale, whatsappConsent: p.whatsapp?.consent === "granted" && !p.whatsapp?.optedOut }} /> : null}
      {has("whatsapp.manage") ? (
      <CommandButton command="handleWhatsAppOptOut" input={{ phone: p.phone, action: p.whatsapp?.optedOut ? "opt_in" : "opt_out", source: "admin" }} label={p.whatsapp?.optedOut ? t("customers.optIn") : t("customers.optOut")} success={t("common.saved")} confirm={t("customers.consentConfirm")} />
    ) : null}
    </>}>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>{t("customers.contact")}</CardTitle></CardHeader>
          <CardContent>
            <DetailList items={[
              { label: t("common.phone"), value: formatPhone(p.phone) },
              { label: t("common.email"), value: p.email ?? "—" },
              { label: t("fields.language"), value: LOCALE_NATIVE_NAMES[p.preferredLocale] },
              { label: t("fields.whatsappConsent"), value: `${t(`consent.${p.whatsapp?.optedOut ? "optedOut" : (p.whatsapp?.consent ?? "unknown")}` as TranslationKey)}${p.whatsapp?.source ? ` · ${p.whatsapp.source}` : ""}` },
              { label: t("customers.portalAccount"), value: p.uid ? t("common.yes") : t("common.no") },
              { label: t("customers.totalPaid"), value: <Money paise={p.stats?.totalPaidPaise ?? 0} /> },
            ]} />
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>{t("customers.services")}</CardTitle></CardHeader>
          <CardContent>
            {(services.data ?? []).length === 0 ? <EmptyState size="compact" icon={LaptopIcon} title={t("services.empty")} /> : (
              <ul className="divide-y divide-border">
                {(services.data ?? []).map((j) => (
                  <li key={j.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <Link className="font-mono text-xs text-primary hover:underline" href={`/admin/services/${j.id}`}>{j.code}</Link>
                    <span className="flex-1 truncate">{j.laptop.brand} {j.laptop.model}</span>
                    <ServiceStatusBadge status={j.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("nav.items.bookings")}</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">{(bookings.data ?? []).map((b) => <li key={b.id} className="flex justify-between"><span className="font-mono text-xs">{b.code}</span><BookingStatusBadge status={b.status} /></li>)}</ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("nav.items.payments")}</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">{(payments.data ?? []).map((x) => <li key={x.id} className="flex justify-between"><span className="font-mono text-xs">{x.code} · {t(`payments.types.${x.type}`)}</span><Money paise={x.amountPaise} /></li>)}</ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("nav.items.invoices")}</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">{(invoices.data ?? []).map((x) => <li key={x.id} className="flex justify-between"><a className="font-mono text-xs text-primary hover:underline" href={`/api/invoices/${x.id}`} target="_blank" rel="noreferrer">{x.code}</a><span>{x.issuedAt ? formatDate(x.issuedAt.toDate(), locale) : ""}</span></li>)}</ul>
          </CardContent>
        </Card>
      </div>
    </PortalPage>
  );
}

/* ================================ calendar ================================= */

export function AdminCalendar() {
  const { t, locale } = useI18n();
  const { ready } = useReady();
  const [month, setMonth] = useState(() => toBusinessDateKey(new Date()).slice(0, 7));
  const first = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(y!, m!, 0).getDate();
  const last = `${month}-${String(daysInMonth).padStart(2, "0")}`;
  const bookings = useLiveCollection<BookingDoc>(ready ? "bookings" : null, [where("preferredDate", ">=", first), where("preferredDate", "<=", last), orderBy("preferredDate")], [ready, month]);
  const services = useLiveCollection<ServiceJobDoc>(ready ? "serviceJobs" : null, [where("status", "in", ["READY_FOR_COLLECTION", "PAYMENT_PENDING", "PARTIALLY_PAID", "PAID"])], [ready]);
  const [view, setView] = useState<"bookings" | "collection">("bookings");
  const startWeekday = (new Date(`${first}T12:00:00+05:30`).getUTCDay() + 6) % 7;
  const cells = Array.from({ length: startWeekday + daysInMonth }, (_, i) => (i < startWeekday ? null : `${month}-${String(i - startWeekday + 1).padStart(2, "0")}`));
  const shift = (d: number) => {
    const dt = new Date(Date.UTC(y!, m! - 1 + d, 1));
    setMonth(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`);
  };
  const today = toBusinessDateKey(new Date());
  const readyJobs = services.data ?? [];
  return (
    <PortalPage title={t("nav.items.calendar")} description={t("calendar.description")} actions={
      <div className="flex gap-1">
        <Button variant={view === "bookings" ? "default" : "outline"} size="sm" onClick={() => setView("bookings")}>{t("calendar.bookings")}</Button>
        <Button variant={view === "collection" ? "default" : "outline"} size="sm" onClick={() => setView("collection")}>{t("calendar.collection")}</Button>
      </div>
    }>
      {view === "collection" ? (
        <Card><CardContent>
          {readyJobs.length === 0 ? <EmptyState size="compact" icon={LaptopIcon} title={t("calendar.noCollections")} /> : (
            <ul className="divide-y divide-border">{readyJobs.map((j) => (
              <li key={j.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <Link href={`/admin/services/${j.id}`} className="font-mono text-xs text-primary hover:underline">{j.code}</Link>
                <span className="flex-1">{j.customerName} · {j.laptop.brand}</span>
                <span className="text-xs text-muted-foreground">{j.readyAt ? formatDateTime(j.readyAt.toDate(), locale) : ""}</span>
                <ServiceStatusBadge status={j.status} />
              </li>
            ))}</ul>
          )}
        </CardContent></Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <p className="text-sm font-semibold">{formatDate(`${first}T12:00:00+05:30`, locale, { day: undefined, month: "long", year: "numeric" })}</p>
            <div className="flex gap-1">
              <Button variant="outline" size="icon-sm" aria-label={t("common.previous")} onClick={() => shift(-1)}><ChevronLeftIcon /></Button>
              <Button variant="outline" size="icon-sm" aria-label={t("common.next")} onClick={() => shift(1)}><ChevronRightIcon /></Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <div className="grid min-w-[720px] grid-cols-7">
              {["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => <div key={d} className="border-b border-border p-2 text-center text-xs font-medium text-muted-foreground">{t(`weekdays.${d}` as TranslationKey)}</div>)}
              {cells.map((day, idx) => {
                const items = day ? (bookings.data ?? []).filter((b) => b.preferredDate === day && !["CUSTOMER_CANCELLED", "REJECTED"].includes(b.status)) : [];
                return (
                  <div key={idx} className={cn("min-h-24 border-r border-b border-border p-1.5 [&:nth-child(7n)]:border-r-0", !day && "bg-muted/40")}>
                    {day ? <span className={cn("mb-1 inline-flex size-6 items-center justify-center rounded-full text-xs", day === today ? "bg-primary font-semibold text-white" : "text-muted-foreground")}>{Number(day.slice(8))}</span> : null}
                    <ul className="space-y-1">
                      {items.slice(0, 4).map((b) => <li key={b.id} className="truncate rounded bg-primary-soft px-1.5 py-0.5 text-[11px]" title={`${b.preferredSlot} ${b.customerName}`}><span className="font-medium">{b.preferredSlot}</span> {b.customerName}</li>)}
                      {items.length > 4 ? <li className="px-1.5 text-[11px] text-muted-foreground">+{items.length - 4}</li> : null}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}
    </PortalPage>
  );
}

/* ================================ estimates ================================ */

export function AdminEstimates() {
  const { t, locale } = useI18n();
  const { ready } = useReady();
  const router = useRouter();
  const state = useLiveCollection<EstimateDoc>(ready ? "estimates" : null, [orderBy("createdAt", "desc")], [ready]);
  return (
    <PortalPage title={t("nav.items.estimates")} description={t("estimates.description")}>
      <LiveTable
        state={state}
        csvName="estimates"
        searchText={(e) => `${e.code} ${e.serviceCode}`}
        statusFilter={{ label: t("common.status"), options: ESTIMATE_STATUSES.map((s) => ({ value: s, label: t(`status.estimate.${s}`) })), get: (e) => e.status }}
        onRowClick={(e) => router.push(`/admin/services/${e.serviceId}`)}
        empty={{ icon: FileTextIcon, title: t("estimate.none") }}
        columns={[
          { id: "code", header: t("fields.estimateId"), cell: (e) => <span className="font-mono text-xs">{e.code} · v{e.version}</span>, value: (e) => e.code, sortable: true },
          { id: "service", header: t("fields.serviceId"), cell: (e) => <span className="font-mono text-xs">{e.serviceCode}</span>, value: (e) => e.serviceCode },
          { id: "total", header: t("estimate.total"), cell: (e) => <Money paise={e.totalPaise} />, value: (e) => e.totalPaise / 100, sortable: true },
          { id: "valid", header: t("estimate.validUntil"), cell: (e) => e.validUntil, value: (e) => e.validUntil },
          { id: "status", header: t("common.status"), cell: (e) => <EstimateStatusBadge status={e.status} />, value: (e) => e.status, sortable: true },
          { id: "created", header: t("fields.created"), cell: (e) => (e.createdAt ? formatDate(e.createdAt.toDate(), locale) : ""), value: (e) => e.createdAt?.toMillis?.() ?? 0, sortable: true },
        ]}
      />
    </PortalPage>
  );
}
