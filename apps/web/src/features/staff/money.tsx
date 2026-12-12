"use client";

import { PAYMENT_METHODS, STAFF_TXN_STATUSES, STAFF_TXN_TYPES, type StaffTxnStatus } from "@lsc/constants";
import type { ServiceJobDoc, StaffTransactionDoc } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy, where } from "firebase/firestore";
import { ArrowDownLeftIcon, ArrowUpRightIcon, HandCoinsIcon, PlusIcon, WalletIcon } from "lucide-react";
import Link from "next/link";
import { ActionDialog } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { StatCard } from "@/components/dashboard/stat-card";
import { StatusBadge } from "@/components/feedback/status-badge";
import type { BadgeTone } from "@/components/ui/badge";
import { useAuth } from "@/features/auth/auth-provider";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDateTime } from "@/lib/utils/format";

type Row = StaffTransactionDoc & { id: string };

const TONE: Record<StaffTxnStatus, BadgeTone> = { PENDING: "warning", VERIFIED: "success", REJECTED: "danger" };

function StaffTxnBadge({ status }: { status: StaffTxnStatus }) {
  const { t } = useI18n();
  return <StatusBadge tone={TONE[status]} label={t(`money.status.${status}` as TranslationKey)} />;
}

/** Combine the date and time pickers into the API's YYYY-MM-DDTHH:mm (money is already converted to paise by the form). */
const toInput = (input: Record<string, unknown>) => {
  const { occurredDate, occurredTime, ...rest } = input as Record<string, unknown> & { occurredDate?: string; occurredTime?: string };
  return { ...rest, serviceId: input.serviceId || undefined, occurredAt: occurredDate ? `${occurredDate}T${occurredTime || "12:00"}` : undefined };
};

function RecordMoneyDialog() {
  const { t } = useI18n();
  const { profile } = useAuth();
  const jobs = useLiveCollection<ServiceJobDoc>(profile?.uid ? "serviceJobs" : null, [where("assignedTechnicianId", "==", profile?.uid ?? "-"), orderBy("updatedAt", "desc")], [profile?.uid], 100);
  return (
    <ActionDialog
      command="recordStaffTransaction"
      title={t("money.record")}
      description={t("money.staffDescription")}
      triggerLabel={<><PlusIcon /> {t("money.record")}</>}
      triggerVariant="accent"
      triggerSize="default"
      triggerTestId="record-money"
      idempotent
      schema={S.recordStaffTransactionSchema}
      transform={toInput}
      initial={{ type: "RECEIVED_FROM_CUSTOMER", method: "cash" }}
      success={t("money.saved")}
      fields={[
        { name: "type", label: t("money.type"), type: "select", required: true, options: STAFF_TXN_TYPES.map((v) => ({ value: v, label: t(`money.types.${v}` as TranslationKey) })) },
        { name: "amountPaise", label: t("money.amount"), type: "money", required: true },
        { name: "method", label: t("money.method"), type: "select", required: true, options: PAYMENT_METHODS.map((m) => ({ value: m, label: t(`payments.methods.${m}` as TranslationKey) })) },
        {
          name: "serviceId",
          label: t("money.repair"),
          type: "select",
          description: t("money.repairHint"),
          options: (jobs.data ?? []).map((j) => ({ value: j.id, label: `${j.repairId ?? j.code} · ${j.customerName} · ${j.laptop.brand} ${j.laptop.model}` })),
        },
        { name: "occurredDate", label: t("money.when"), type: "date", description: t("money.whenHint") },
        { name: "occurredTime", label: " ", type: "time" },
        { name: "note", label: t("money.note"), type: "text" },
      ]}
    />
  );
}

function sums(rows: Row[]) {
  const ok = rows.filter((r) => r.status !== "REJECTED");
  const received = ok.filter((r) => r.type === "RECEIVED_FROM_CUSTOMER").reduce((a, r) => a + r.amountPaise, 0);
  const handed = ok.filter((r) => r.type === "HANDED_TO_SHOP").reduce((a, r) => a + r.amountPaise, 0);
  return { received, handed, holding: received - handed };
}

function columns(t: (k: TranslationKey, v?: Record<string, string | number>) => string, locale: Parameters<typeof formatDateTime>[1], withStaff: boolean) {
  return [
    { id: "when", header: t("money.when"), cell: (r: Row) => <span className="whitespace-nowrap text-xs tabular-nums">{r.occurredAt ? formatDateTime(r.occurredAt.toDate(), locale) : "…"}</span>, value: (r: Row) => r.occurredAt?.toMillis?.() ?? 0, sortable: true },
    ...(withStaff ? [{ id: "staff", header: t("money.staff"), cell: (r: Row) => r.staffName, value: (r: Row) => r.staffName, sortable: true }] : []),
    {
      id: "type",
      header: t("money.type"),
      cell: (r: Row) => (
        <span className="inline-flex items-center gap-1.5">
          {r.type === "RECEIVED_FROM_CUSTOMER" ? <ArrowDownLeftIcon className="size-4 text-success" aria-hidden /> : <ArrowUpRightIcon className="size-4 text-primary" aria-hidden />}
          {t(`money.types.${r.type}` as TranslationKey)}
        </span>
      ),
      value: (r: Row) => r.type,
    },
    { id: "amount", header: t("money.amount"), cell: (r: Row) => <span className="font-medium tabular-nums"><Money paise={r.amountPaise} /></span>, value: (r: Row) => r.amountPaise / 100, sortable: true },
    { id: "method", header: t("money.method"), cell: (r: Row) => t(`payments.methods.${r.method}` as TranslationKey), value: (r: Row) => r.method },
    {
      id: "repair",
      header: t("money.repair"),
      cell: (r: Row) => (r.serviceId ? <Link className="font-mono text-xs text-primary hover:underline" href={withStaff ? `/admin/services/${r.serviceId}` : `/staff/job-details/${r.serviceId}`}>{r.repairId ?? r.serviceCode}</Link> : "—"),
      value: (r: Row) => r.repairId ?? r.serviceCode ?? "",
    },
    { id: "note", header: t("money.note"), cell: (r: Row) => <span className="text-xs text-muted-foreground">{[r.note, r.reviewNote ? `↳ ${r.reviewNote}` : null].filter(Boolean).join(" ") || "—"}</span>, value: (r: Row) => r.note ?? "" },
    {
      id: "status",
      header: t("common.status"),
      cell: (r: Row) => (
        <div className="flex flex-col items-start gap-0.5">
          <StaffTxnBadge status={r.status} />
          {r.reviewedBy ? <span className="text-[11px] text-muted-foreground">{t("money.reviewedBy", { name: r.reviewedBy.name })}</span> : null}
        </div>
      ),
      value: (r: Row) => r.status,
    },
  ];
}

/** Staff: own entries only (rules enforce staffUid == caller). */
export function StaffMoneyPage() {
  const { t, locale } = useI18n();
  const { profile } = useAuth();
  const state = useLiveCollection<Row>(profile?.uid ? "staffTransactions" : null, [where("staffUid", "==", profile?.uid ?? "-"), orderBy("createdAt", "desc")], [profile?.uid], 500);
  const s = sums(state.data ?? []);
  return (
    <PortalPage title={t("money.title")} description={t("money.staffDescription")} actions={<RecordMoneyDialog />}>
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label={t("money.received")} value={<Money paise={s.received} />} icon={ArrowDownLeftIcon} tone="green" />
        <StatCard label={t("money.handed")} value={<Money paise={s.handed} />} icon={ArrowUpRightIcon} tone="blue" />
        <StatCard label={t("money.holding")} value={<Money paise={s.holding} />} icon={WalletIcon} tone="blue" hint={t("money.holdingHint")} />
      </section>
      <LiveTable
        testId="staff-money"
        state={state}
        csvName="my-money-entries"
        searchText={(r) => `${r.repairId ?? ""} ${r.serviceCode ?? ""} ${r.note ?? ""}`}
        statusFilter={{ label: t("money.allStatuses"), options: STAFF_TXN_STATUSES.map((v) => ({ value: v, label: t(`money.status.${v}` as TranslationKey) })), get: (r) => r.status }}
        empty={{ icon: HandCoinsIcon, title: t("money.empty") }}
        columns={columns(t, locale, false)}
      />
    </PortalPage>
  );
}

function ReviewButtons({ row }: { row: Row }) {
  const { t } = useI18n();
  const { profile } = useAuth();
  if (row.status !== "PENDING" || profile?.role !== "admin") return null;
  return (
    <div className="flex gap-1.5">
      <ActionDialog command="reviewStaffTransaction" title={t("money.reviewTitle")} description={`${row.staffName} · ${t(`money.types.${row.type}` as TranslationKey)} · ₹${(row.amountPaise / 100).toFixed(2)}`} triggerLabel={t("money.verify")} triggerSize="sm" schema={S.reviewStaffTransactionSchema} extra={{ transactionId: row.id, decision: "verify" }} fields={[{ name: "note", label: t("money.note"), type: "text" }]} submitLabel={t("money.verify")} success={t("money.reviewed")} />
      <ActionDialog command="reviewStaffTransaction" title={t("money.reviewTitle")} triggerLabel={t("money.reject")} triggerSize="sm" triggerVariant="outline" schema={S.reviewStaffTransactionSchema} extra={{ transactionId: row.id, decision: "reject" }} fields={[{ name: "note", label: t("money.reviewNote"), type: "text", required: true }]} submitLabel={t("money.reject")} success={t("money.reviewed")} />
    </div>
  );
}

/** Admin: every staff entry, with verify/reject. */
export function AdminStaffMoney() {
  const { t, locale } = useI18n();
  const state = useLiveCollection<Row>("staffTransactions", [orderBy("createdAt", "desc")], [], 500);
  const rows = state.data ?? [];
  const pending = rows.filter((r) => r.status === "PENDING").length;
  return (
    <PortalPage title={t("money.adminTitle")} description={t("money.adminDescription")} actions={pending ? <span className="text-sm font-medium text-warning">{t("money.pendingCount", { count: pending })}</span> : undefined}>
      <LiveTable
        testId="admin-staff-money"
        state={state}
        csvName="staff-money-entries"
        initialSort={{ id: "when", desc: true }}
        searchText={(r) => `${r.staffName} ${r.repairId ?? ""} ${r.serviceCode ?? ""} ${r.note ?? ""}`}
        statusFilter={{ label: t("money.allStatuses"), options: STAFF_TXN_STATUSES.map((v) => ({ value: v, label: t(`money.status.${v}` as TranslationKey) })), get: (r) => r.status }}
        empty={{ icon: HandCoinsIcon, title: t("money.empty") }}
        columns={[...columns(t, locale, true), { id: "actions", header: "", cell: (r: Row) => <ReviewButtons row={r} /> }]}
      />
    </PortalPage>
  );
}
