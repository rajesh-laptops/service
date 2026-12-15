"use client";

import { isServiceActive } from "@lsc/business-rules";
import { problemSummary } from "@lsc/constants";
import { BOOKING_STATUSES, ESTIMATE_STATUSES, LAPTOP_BRANDS, PROBLEM_CATEGORIES, SERVICE_STATUSES, SUPPORTED_LOCALES, TIME_SLOTS } from "@lsc/constants";
import type { BookingDoc, CustomerProfile, EstimateDoc, InvoiceDoc, PaymentDoc, ServiceJobDoc, StaffProfile } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy, where } from "firebase/firestore";
import { CalendarCheck2Icon, ChevronLeftIcon, ChevronRightIcon, ClipboardListIcon, FileTextIcon, LaptopIcon, ReceiptIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { DetailList, DetailSection } from "@/components/dialogs/detail-drawer";
import { EmptyState } from "@/components/feedback/empty-state";
import { BookingStatusBadge, EstimateStatusBadge, ServiceStatusBadge } from "@/components/feedback/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/auth-provider";
import { CustomerPhoneWithActions } from "@/features/customers/customer-contact-actions";
import { useLiveCollection, useStaffProfiles, useLiveDoc } from "@/lib/data/firestore-hooks";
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

/** Full booking page: every detail on one screen (no half-page drawer), with the actions on top. */
export function AdminBookingDetail({ bookingId }: { bookingId: string }) {
  const { t, locale } = useI18n();
  const { ready } = useReady();
  const doc = useLiveDoc<BookingDoc>(ready ? `bookings/${bookingId}` : null, [ready, bookingId]);
  if (!doc.data) {
    return (
      <PortalPage title={t("nav.items.bookings")} actions={<Button asChild variant="ghost"><Link href="/admin/bookings"><ChevronLeftIcon /> {t("common.back")}</Link></Button>}>
        <Card>
          <EmptyState
            icon={CalendarCheck2Icon}
            title={doc.status === "loading" ? t("common.loading") : doc.status === "error" ? t("errors.loadFailed") : t("errors.recordNotFoundTitle")}
            description={doc.status === "error" ? doc.error?.message : undefined}
          />
        </Card>
      </PortalPage>
    );
  }
  const b = doc.data;
  return (
    <PortalPage
      title={`${b.customerName} · ${b.code}`}
      description={`${formatDate(`${b.preferredDate}T12:00:00+05:30`, locale)} · ${b.preferredSlot}`}
      actions={<Button asChild variant="ghost"><Link href="/admin/bookings"><ChevronLeftIcon /> {t("common.back")}</Link></Button>}
    >
      <BookingDetailBody booking={b} />
    </PortalPage>
  );
}

function BookingDetailBody({ booking }: { booking: WithId<BookingDoc> }) {
  const { t } = useI18n();
  const { ready, has } = useReady();
  const o = useOptions();
  const canEdit = has("bookings.update");
  const canReadStaff = canEdit || has("services.assign") || has("staff.view");
  const events = useLiveCollection<{ message: string; actor: { name: string }; at?: { toDate(): Date }; internal: boolean }>(ready && booking ? `bookings/${booking.id}/events` : null, [orderBy("at", "asc")], [ready, booking?.id]);
  const staff = useStaffProfiles<StaffProfile>(ready && booking && canReadStaff ? "staffProfiles" : null, [], [ready, !!booking, canReadStaff]);
  const b = booking;
  const staffOptions = (staff.data ?? []).filter((s) => s.status === "active").map((s) => ({ value: s.id, label: s.name }));
  const open = ["NEW", "CONFIRMED", "RESCHEDULED", "RESCHEDULE_REQUESTED"].includes(b.status);
  return (
    <div className="space-y-4" data-testid="booking-detail">
      <Card className="animate-card-enter"><CardContent className="flex flex-wrap items-center gap-3 p-4">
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
      </CardContent></Card>
      <div className="stagger-children grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card><CardContent className="p-4 sm:p-5">
      <DetailSection title={t("bookings.customer")}>
        <DetailList items={[
          { label: t("track.repairId"), value: <span className="font-mono font-semibold">{b.repairId ?? "—"}</span> },
          { label: t("common.name"), value: b.customerName },
          { label: t("common.phone"), value: <CustomerPhoneWithActions phone={b.customerPhone} customerName={b.customerName} size="sm" testIdPrefix="booking-detail-contact" /> },
          { label: t("common.email"), value: b.customerEmail ?? "—" },
          { label: t("fields.language"), value: LOCALE_NATIVE_NAMES[b.preferredLocale] },
          { label: t("fields.whatsappConsent"), value: b.whatsappConsent ? t("common.yes") : t("common.no") },
        ]} />
      </DetailSection>
      </CardContent></Card>
      <Card><CardContent className="p-4 sm:p-5">
      <DetailSection title={t("bookings.laptop")}>
        <DetailList items={[
          { label: t("fields.laptop"), value: `${b.laptop.brand} ${b.laptop.model}` },
          { label: t("fields.serialNumber"), value: b.laptop.serialNumber ?? "—" },
          { label: t("fields.category"), value: t(`categories.${b.problemCategory}`) },
          { label: t("fields.description"), value: b.description },
          { label: t("common.notes"), value: b.notes ?? "—" },
          { label: t("fields.appointment"), value: `${b.preferredDate} · ${b.preferredSlot}` },
        ]} />
        {b.images?.length ? (
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {b.images.map((src) => (
              <a key={src} href={src} target="_blank" rel="noreferrer" className="overflow-hidden rounded-lg border border-border">
                {/* eslint-disable-next-line @next/next/no-img-element -- customer-uploaded photo */}
                <img src={src} alt="" loading="lazy" className="img-zoom-hover aspect-square w-full object-cover" />
              </a>
            ))}
          </div>
        ) : null}
      </DetailSection>
      </CardContent></Card>
      </div>
      <Card><CardContent className="p-4 sm:p-5">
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
      </CardContent></Card>
    </div>
  );
}

export function AdminBookings() {
  const { t, locale } = useI18n();
  const { ready } = useReady();
  const params = useSearchParams();
  const router = useRouter();
  const state = useLiveCollection<BookingDoc>(ready ? "bookings" : null, [orderBy("createdAt", "desc")], [ready]);
  // Old links (?id= / ?open=) open the full booking page.
  const legacyId = params.get("id") ?? params.get("open");
  useEffect(() => {
    if (legacyId) router.replace(`/admin/bookings/${legacyId}`);
  }, [legacyId, router]);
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
        onRowClick={(b) => router.push(`/admin/bookings/${b.id}`)}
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
          { id: "customer", header: t("fields.customer"), cell: (b) => <div><p className="font-medium">{b.customerName}</p><CustomerPhoneWithActions phone={b.customerPhone} customerName={b.customerName} size="sm" className="mt-1" /></div>, value: (b) => b.customerName, sortable: true },
          { id: "laptop", header: t("fields.laptop"), cell: (b) => `${b.laptop.brand} ${b.laptop.model}`, value: (b) => `${b.laptop.brand} ${b.laptop.model}` },
          { id: "category", header: t("fields.category"), cell: (b) => t(`categories.${b.problemCategory}`), value: (b) => b.problemCategory },
          { id: "slot", header: t("fields.appointment"), cell: (b) => `${formatDate(`${b.preferredDate}T12:00:00+05:30`, locale)} · ${b.preferredSlot}`, value: (b) => `${b.preferredDate} ${b.preferredSlot}`, sortable: true },
          { id: "status", header: t("common.status"), cell: (b) => <BookingStatusBadge status={b.status} />, value: (b) => b.status, sortable: true },
          { id: "created", header: t("fields.created"), cell: (b) => (b.createdAt ? formatDate(b.createdAt.toDate(), locale) : ""), value: (b) => b.createdAt?.toMillis?.() ?? 0, sortable: true },
        ]}
      />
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
  const staff = useStaffProfiles<StaffProfile>(ready && canReadStaff ? "staffProfiles" : null, [], [ready, canReadStaff]);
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
        { name: "problems", label: t("problems.label"), type: "problems", wide: true },
        { name: "problemDescription", label: t("problems.details"), type: "textarea", wide: true },
        { name: "intake.deviceCondition", label: t("intake.device"), type: "select", options: cond, required: true },
        { name: "intake.screenCondition", label: t("intake.screen"), type: "select", options: cond, required: true },
        { name: "intake.bodyCondition", label: t("intake.body"), type: "select", options: cond, required: true },
        { name: "intake.keyboardCondition", label: t("intake.keyboard"), type: "select", options: cond, required: true },
        { name: "intake.powerCondition", label: t("intake.power"), type: "select", required: true, options: ["powers_on", "no_power", "intermittent", "not_checked"].map((v) => ({ value: v, label: t(`intake.powerOptions.${v}` as TranslationKey) })) },
        { name: "intake.visibleDamage", label: t("intake.visibleDamage"), type: "text" },
        { name: "intake.chargerReceived", label: t("intake.charger"), type: "switch" },
        { name: "intake.bagReceived", label: t("intake.bag"), type: "switch" },
        { name: "intake.otherAccessories", label: t("intake.otherAccessories"), type: "text", wide: true },
        { name: "intake.customerReportedIssue", label: t("intake.reportedIssue"), type: "text", wide: true },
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
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const unassignedCount = useMemo(() => (state.data ?? []).filter((j) => !j.assignedTechnicianId && isServiceActive(j.status)).length, [state.data]);
  const filtered = useMemo(() => {
    if (!state.data) return state;
    let data = statuses ? state.data.filter((j) => statuses.includes(j.status)) : state.data;
    if (unassignedOnly) data = data.filter((j) => !j.assignedTechnicianId && isServiceActive(j.status));
    return { ...state, data };
  }, [state, statuses, unassignedOnly]) as typeof state;
  return (
    <PortalPage title={title} description={description} actions={actions}>
      {unassignedCount > 0 || unassignedOnly ? (
        <button
          type="button"
          onClick={() => setUnassignedOnly((v) => !v)}
          data-testid="unassigned-queue"
          className={cn("flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors", unassignedOnly ? "border-primary bg-primary-soft/50" : "border-warning/40 bg-warning-soft/40 hover:bg-warning-soft/60")}
        >
          <span><span className="font-semibold">{t("services.unassignedQueue", { n: unassignedCount })}</span> <span className="text-muted-foreground">· {t("services.unassignedHint")}</span></span>
          <span className="shrink-0 text-xs font-medium text-primary">{unassignedOnly ? t("services.showAll") : t("services.showUnassigned")}</span>
        </button>
      ) : null}
      <LiveTable
        testId="services-table"
        state={filtered}
        csvName="service-jobs"
        initialSort={{ id: "updated", desc: true }}
        searchText={(j) => `${j.code} ${j.repairId ?? ""} ${(j.previousRepairIds ?? []).join(" ")} ${j.laptopId ?? ""} ${j.customerName} ${j.customerPhone} ${j.laptop.brand} ${j.laptop.model} ${j.laptop.serialNumber ?? ""}`}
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
          {
            id: "customer",
            header: t("fields.customer"),
            cell: (j) => (
              <div>
                <p className="font-medium">{j.customerName}</p>
                <CustomerPhoneWithActions phone={j.customerPhone} customerName={j.customerName} size="sm" className="mt-1" />
                {j.finance?.chargesTotalPaise > j.finance?.netPaidPaise ? (
                  <p className="mt-0.5 text-[11px] font-semibold text-warning">Due <Money paise={j.finance.chargesTotalPaise - j.finance.netPaidPaise} /></p>
                ) : null}
              </div>
            ),
            value: (j) => j.customerName,
            sortable: true,
          },
          { id: "laptop", header: t("fields.laptop"), cell: (j) => `${j.laptop.brand} ${j.laptop.model}`, value: (j) => `${j.laptop.brand} ${j.laptop.model}` },
          { id: "problem", header: t("fields.problem"), cell: (j) => <span className="block max-w-[220px] truncate">{problemSummary(j.problems, j.problemDescription) || "—"}</span>, value: (j) => problemSummary(j.problems, j.problemDescription) },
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
  return (
    <ServicesTable
      constraints={[orderBy("updatedAt", "desc")]}
      deps={[]}
      basePath="/admin/services"
      title={t("nav.items.services")}
      description={t("services.description")}
      actions={
        has("services.create") || has("invoices.create") ? (
          <div className="flex flex-wrap items-center gap-2">
            {has("invoices.create") ? (
              <Button asChild variant="outline" data-testid="admin-services-invoice">
                <Link href="/admin/invoices/new"><ReceiptIcon /> Create Invoice</Link>
              </Button>
            ) : null}
            {has("services.create") ? (
              <Button asChild data-testid="walk-in"><Link href="/admin/services/new">{t("register.button")}</Link></Button>
            ) : null}
          </div>
        ) : null
      }
    />
  );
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
          { id: "phone", header: t("common.phone"), cell: (c) => <CustomerPhoneWithActions phone={c.phone} customerName={c.name} size="sm" />, value: (c) => c.phone },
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
  if (!c.data) {
    return (
      <PortalPage title={t("customers.profile")} actions={<Button asChild variant="ghost"><Link href="/admin/customers"><ChevronLeftIcon /> {t("common.back")}</Link></Button>}>
        <Card>
          <EmptyState
            icon={UsersIcon}
            title={c.status === "loading" ? t("common.loading") : c.status === "error" ? t("errors.loadFailed") : t("errors.recordNotFoundTitle")}
            description={c.status === "error" ? c.error?.message : undefined}
          />
        </Card>
      </PortalPage>
    );
  }
  const p = c.data;
  const invoiceBalancePaise = (invoices.data ?? []).reduce((sum, inv) => sum + Math.max(0, inv.balancePaise ?? 0), 0);
  return (
    <PortalPage
      title={p.name}
      description={`${p.code} · ${formatPhone(p.phone)}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost"><Link href="/admin/customers"><ChevronLeftIcon /> {t("common.back")}</Link></Button>
          {has("invoices.create") ? (
            <Button asChild variant="outline" data-testid="customer-create-invoice">
              <Link href={`/admin/invoices/new?${new URLSearchParams({ customerName: p.name, customerPhone: p.phone }).toString()}`}>
                <ReceiptIcon /> Create Invoice
              </Link>
            </Button>
          ) : null}
          {has("services.create") ? (
            <Button asChild>
              <Link href={`/admin/services/new?${new URLSearchParams({ name: p.name, phone: p.phone, ...(p.email ? { email: p.email } : {}), lang: p.preferredLocale }).toString()}`}>
                {t("customers.repairLaptop")}
              </Link>
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>{t("customers.contact")}</CardTitle></CardHeader>
          <CardContent>
            <DetailList items={[
              { label: t("fields.customerId"), value: <span className="font-mono font-medium">{p.code}</span> },
              { label: t("common.phone"), value: <CustomerPhoneWithActions phone={p.phone} customerName={p.name} size="md" testIdPrefix="admin-customer-contact" phoneClassName="text-sm font-medium text-foreground" /> },
              { label: t("common.email"), value: p.email ?? "—" },
              { label: t("fields.language"), value: LOCALE_NATIVE_NAMES[p.preferredLocale] },
              { label: t("fields.whatsappConsent"), value: `${t(`consent.${p.whatsapp?.optedOut ? "optedOut" : (p.whatsapp?.consent ?? "unknown")}` as TranslationKey)}${p.whatsapp?.source ? ` · ${p.whatsapp.source}` : ""}` },
              { label: t("customers.portalAccount"), value: p.uid ? t("common.yes") : t("common.no") },
              { label: t("customers.totalPaid"), value: <Money paise={p.stats?.totalPaidPaise ?? 0} /> },
              { label: "Unpaid balance", value: <span className={cn("font-semibold", invoiceBalancePaise > 0 ? "text-warning" : "text-success")}><Money paise={invoiceBalancePaise} /></span> },
            ]} />
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>{t("customers.services")}</CardTitle></CardHeader>
          <CardContent>
            {(services.data ?? []).length === 0 ? <EmptyState size="compact" icon={LaptopIcon} title={t("services.empty")} /> : (
              <ul className="divide-y divide-border">
                {(services.data ?? []).map((j) => {
                  const due = Math.max(0, (j.finance?.chargesTotalPaise ?? 0) - (j.finance?.netPaidPaise ?? 0));
                  return (
                    <li key={j.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm sm:flex-nowrap sm:gap-3">
                      <Link className="font-mono text-xs font-semibold text-primary hover:underline" href={`/admin/services/${j.id}`}>{j.repairId ?? j.code}</Link>
                      <span className="min-w-0 flex-1 truncate">{j.laptop.brand} {j.laptop.model}</span>
                      {due > 0 ? <span className="text-xs font-semibold text-warning">Due <Money paise={due} /></span> : null}
                      <ServiceStatusBadge status={j.status} />
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("nav.items.bookings")}</CardTitle></CardHeader>
          <CardContent>
            {(bookings.data ?? []).length === 0 ? (
              <EmptyState size="compact" icon={CalendarCheck2Icon} title={t("bookings.empty")} />
            ) : (
              <ul className="space-y-2 text-sm">
                {(bookings.data ?? []).map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-2">
                    <Link href={`/admin/bookings/${b.id}`} className="font-mono text-xs text-primary hover:underline">{b.code}</Link>
                    <BookingStatusBadge status={b.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("nav.items.payments")}</CardTitle></CardHeader>
          <CardContent>
            {(payments.data ?? []).length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">No payments recorded yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {(payments.data ?? []).map((x) => (
                  <li key={x.id} className="flex justify-between gap-2">
                    <span className="font-mono text-xs">{x.code} · {t(`payments.types.${x.type}`)}</span>
                    <Money paise={x.amountPaise} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("nav.items.invoices")}</CardTitle></CardHeader>
          <CardContent>
            {(invoices.data ?? []).length === 0 ? (
              <EmptyState size="compact" icon={ReceiptIcon} title={t("invoices.none")} />
            ) : (
              <ul className="space-y-2 text-sm">
                {(invoices.data ?? []).map((x) => (
                  <li key={x.id} className="flex justify-between gap-2">
                    <a className="font-mono text-xs text-primary hover:underline" href={`/api/invoices/${x.id}`} target="_blank" rel="noreferrer">{x.code}</a>
                    <span className="text-xs text-muted-foreground">{x.issuedAt ? formatDate(x.issuedAt.toDate(), locale) : ""}</span>
                  </li>
                ))}
              </ul>
            )}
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
  const shift = (d: number) => {
    const dt = new Date(Date.UTC(y!, m! - 1 + d, 1));
    setMonth(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`);
  };
  const today = toBusinessDateKey(new Date());
  const readyJobs = services.data ?? [];
  const days = Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  const byDay = useMemo(() => {
    const map = new Map<string, BookingDoc[]>();
    for (const b of bookings.data ?? []) {
      if (["CUSTOMER_CANCELLED", "REJECTED"].includes(b.status)) continue;
      map.set(b.preferredDate, [...(map.get(b.preferredDate) ?? []), b]);
    }
    return map;
  }, [bookings.data]);
  const [pickedDay, setSelectedDay] = useState<string | null>(null);
  const selectedDay = pickedDay && pickedDay.startsWith(month) ? pickedDay : today.startsWith(month) ? today : first;
  const dayItems = [...(byDay.get(selectedDay) ?? [])].sort((a, b) => a.preferredSlot.localeCompare(b.preferredSlot));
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
          {/* Horizontal day cards: swipe on a phone, the busy days stand out. */}
          <div className="scrollbar-thin flex snap-x gap-2 overflow-x-auto px-4 py-3" data-testid="calendar-days">
            {days.map((day) => {
              const count = byDay.get(day)?.length ?? 0;
              const active = day === selectedDay;
              return (
                <button
                  key={day}
                  type="button"
                  ref={day === selectedDay ? (el) => el?.scrollIntoView({ block: "nearest", inline: "center" }) : undefined}
                  onClick={() => setSelectedDay(day)}
                  className={cn(
                    "press-effect flex w-16 shrink-0 snap-start flex-col items-center gap-0.5 rounded-xl border px-2 py-2.5 transition-colors",
                    active ? "border-primary bg-primary text-primary-foreground shadow-sm" : "border-border bg-card hover:border-primary/40",
                    day === today && !active && "border-primary/60",
                  )}
                >
                  <span className={cn("text-[11px] font-medium uppercase", active ? "text-white/80" : "text-muted-foreground")}>{formatDate(`${day}T12:00:00+05:30`, locale, { weekday: "short", day: undefined, month: undefined, year: undefined })}</span>
                  <span className="text-lg leading-none font-semibold tabular-nums">{Number(day.slice(8))}</span>
                  <span className={cn("mt-0.5 h-4 min-w-4 rounded-full px-1 text-[10px] leading-4 font-semibold tabular-nums", count ? (active ? "bg-white/25" : "bg-primary-soft text-primary-soft-foreground") : "opacity-0")}>{count}</span>
                </button>
              );
            })}
          </div>
          <div className="border-t border-border p-4">
            <p className="mb-3 text-sm font-semibold">{formatDate(`${selectedDay}T12:00:00+05:30`, locale, { weekday: "long", day: "numeric", month: "long", year: undefined })}</p>
            {dayItems.length === 0 ? <EmptyState size="compact" icon={CalendarCheck2Icon} title={t("calendar.noBookingsDay")} /> : (
              <ul className="stagger-children grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {dayItems.map((b) => (
                  <li key={b.id}>
                    <Link href={`/admin/bookings/${b.id}`} className="card-interactive flex items-center gap-3 rounded-xl border border-border bg-card p-3">
                      <span className="flex h-11 w-16 shrink-0 flex-col items-center justify-center rounded-lg bg-primary-soft text-primary-soft-foreground">
                        <span className="text-[11px] font-semibold">{b.preferredSlot}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{b.customerName}</span>
                        <span className="block truncate text-xs text-muted-foreground">{b.laptop?.brand} {b.laptop?.model} · {formatPhone(b.customerPhone)}</span>
                      </span>
                      <BookingStatusBadge status={b.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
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
