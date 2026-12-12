"use client";

import { PAYMENT_METHODS } from "@lsc/constants";
import * as S from "@lsc/validation";
import { CheckCircle2Icon, IndianRupeeIcon, SearchIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ActionDialog } from "@/components/app/action-dialog";
import { Money } from "@/components/app/money";
import { EmptyState } from "@/components/feedback/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-provider";
import { runCommand } from "@/lib/api/client";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime, formatPhone } from "@/lib/utils/format";

interface Repair {
  serviceId: string;
  repairId: string;
  code: string;
  customerName: string;
  customerPhone: string;
  laptop: string;
  deliveredAt: string | null;
  chargesPaise: number;
  paidPaise: number;
}
interface PaymentRow {
  id: string;
  code: string;
  type: string;
  amountPaise: number;
  method: string;
  reference: string | null;
  reversed: boolean;
  recordedBy: string;
  at: string | null;
}

/**
 * Record payments after handover: find the delivered repair (Repair ID, mobile or name), record the
 * actual amount received (partial or multiple payments allowed), and see who recorded what, when.
 * Delivery is never blocked by this — it happens separately on the repair page.
 */
export function PaymentDesk() {
  const { t, locale } = useI18n();
  const { getToken } = useAuth();
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const [repairs, setRepairs] = useState<Repair[] | null>(null);
  const [selected, setSelected] = useState<string | null>(params?.get("service") ?? null);
  const [detail, setDetail] = useState<{ repair: Repair; payments: PaymentRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      const res = await runCommand<{ repairs: Repair[] }>("searchDeliveredRepairs", { q }, await getToken());
      if (!live) return;
      if (res.ok) {
        setRepairs(res.data.repairs);
        setError(null);
      } else setError(res.error.message);
    }, q ? 350 : 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, getToken]);

  const loadDetail = useCallback(async (serviceId: string) => {
    const res = await runCommand<{ repair: Repair; payments: PaymentRow[] }>("listRepairPayments", { serviceId }, await getToken());
    if (res.ok) setDetail(res.data);
    else setError(res.error.message);
  }, [getToken]);

  useEffect(() => {
    if (!selected) return;
    let live = true;
    void (async () => {
      const res = await runCommand<{ repair: Repair; payments: PaymentRow[] }>("listRepairPayments", { serviceId: selected }, await getToken());
      if (!live) return;
      if (res.ok) setDetail(res.data);
      else setError(res.error.message);
    })();
    return () => {
      live = false;
    };
  }, [selected, getToken]);

  const r = detail?.repair;
  const balance = r ? Math.max(0, r.chargesPaise - r.paidPaise) : 0;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]" data-testid="payment-desk">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{t("paymentDesk.selectTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("paymentDesk.searchPlaceholder")} className="h-11 pl-9" data-testid="payment-desk-search" />
          </div>
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
          {repairs === null ? (
            <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton-shimmer h-14 rounded-lg" />)}</div>
          ) : repairs.length === 0 ? (
            <EmptyState size="compact" icon={IndianRupeeIcon} title={t("paymentDesk.noDelivered")} />
          ) : (
            <ul className="max-h-[480px] divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {repairs.map((x) => {
                const due = Math.max(0, x.chargesPaise - x.paidPaise);
                return (
                  <li key={x.serviceId}>
                    <button type="button" onClick={() => setSelected(x.serviceId)} className={cn("flex w-full items-center justify-between gap-3 px-3 py-3 text-left transition-colors hover:bg-muted/40", selected === x.serviceId && "bg-primary-soft/50")}>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{x.customerName}</span>
                        <span className="block truncate font-mono text-xs text-primary">{x.repairId}</span>
                        <span className="block truncate text-xs text-muted-foreground">{x.laptop}{x.deliveredAt ? ` · ${formatDate(new Date(x.deliveredAt), locale)}` : ""}</span>
                      </span>
                      <span className="shrink-0 text-right text-xs">
                        {x.paidPaise > 0 ? <span className="block font-semibold text-success"><Money paise={x.paidPaise} /></span> : <span className="block text-muted-foreground">{t("paymentDesk.notRecorded")}</span>}
                        {due > 0 && x.paidPaise > 0 ? <span className="block text-warning"><Money paise={due} /> {t("paymentDesk.due")}</span> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        {!r ? (
          <EmptyState icon={IndianRupeeIcon} title={t("paymentDesk.pickRepair")} description={t("paymentDesk.pickRepairHint")} />
        ) : (
          <CardContent className="space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-sm font-semibold text-primary">{r.repairId}</p>
                <p className="text-base font-semibold">{r.customerName}</p>
                <p className="text-sm text-muted-foreground">{formatPhone(r.customerPhone)} · {r.laptop}</p>
              </div>
              <ActionDialog
                command="createPayment"
                title={t("payments.record")}
                description={`${r.repairId} · ${r.customerName}`}
                triggerLabel={t("payments.record")}
                triggerTestId="record-payment"
                idempotent
                schema={S.createPaymentSchema}
                extra={{ serviceId: r.serviceId }}
                success={t("job.toasts.payment")}
                initial={{ method: "cash", ...(balance > 0 ? { amountPaise: (balance / 100).toFixed(2) } : {}) }}
                onDone={() => void loadDetail(r.serviceId)}
                fields={[
                  { name: "amountPaise", label: t("paymentDesk.amountReceived"), type: "money", required: true },
                  { name: "method", label: t("payments.method"), type: "select", required: true, options: PAYMENT_METHODS.map((m) => ({ value: m, label: t(`payments.methods.${m}`) })) },
                  { name: "reference", label: t("paymentDesk.referenceOptional"), type: "text" },
                  { name: "notes", label: t("common.notes"), type: "text" },
                ]}
              />
            </div>
            {r.chargesPaise > 0 ? (
              <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
                {t("paymentDesk.summary")}: <Money paise={r.chargesPaise} /> · {t("finance.paid")} <span className="font-semibold text-success"><Money paise={r.paidPaise} /></span>
                {balance > 0 ? <> · {t("paymentDesk.due")} <span className="font-semibold"><Money paise={balance} /></span></> : <CheckCircle2Icon className="ml-1 inline size-4 text-success" />}
              </p>
            ) : null}
            <div>
              <p className="mb-2 text-sm font-semibold">{t("paymentDesk.history")}</p>
              {detail.payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("paymentDesk.noPayments")}</p>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {detail.payments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                      <span className="min-w-0">
                        <span className="block font-medium">{t(`payments.methods.${p.method}` as never)}{p.reversed ? ` · ${t("payments.reversed")}` : ""}{p.type !== "PAYMENT" ? ` · ${t(`payments.types.${p.type}` as never)}` : ""}</span>
                        <span className="block text-xs text-muted-foreground">{p.recordedBy} · {p.at ? formatDateTime(new Date(p.at), locale) : ""}{p.reference ? ` · ${p.reference}` : ""}</span>
                      </span>
                      <span className={cn("shrink-0 font-semibold tabular-nums", p.type === "PAYMENT" ? "" : "text-destructive")}><Money paise={p.type === "PAYMENT" ? p.amountPaise : -p.amountPaise} /></span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        )}
      </Card>
    </div>
  );
}
