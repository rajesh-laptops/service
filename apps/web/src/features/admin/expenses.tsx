"use client";

import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from "@lsc/constants";
import type { ExpenseDoc } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy } from "firebase/firestore";
import { ClockIcon, IndianRupeeIcon, RefreshCwIcon, TrendingDownIcon, TrendingUpIcon, WalletIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ActionDialog } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { StatCard } from "@/components/dashboard/stat-card";
import { Badge } from "@/components/ui/badge";
import { useReady } from "@/features/admin/operations";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CommandButton } from "@/components/app/action-dialog";
import { newRequestId, runCommand } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDate, toBusinessDateKey } from "@/lib/utils/format";

function NewExpenseDialog({ onSaved }: { onSaved?: () => void }) {
  const { t } = useI18n();
  const [requestId, setRequestId] = useState(newRequestId);
  const today = toBusinessDateKey(new Date());
  return (
    <ActionDialog
      command="createExpense"
      title={t("expenses.add")}
      description={t("expenses.addHint")}
      triggerLabel={t("expenses.add")}
      triggerSize="default"
      triggerTestId="add-expense"
      schema={S.createExpenseSchema}
      extra={{ clientRequestId: requestId }}
      success={t("expenses.recorded")}
      onDone={() => { setRequestId(newRequestId()); onSaved?.(); }}
      initial={{ date: today, category: "parts_purchase", method: "upi" }}
      fields={[
        { name: "date", label: t("fields.date"), type: "date", required: true },
        {
          name: "category",
          label: t("fields.category"),
          type: "select",
          required: true,
          options: EXPENSE_CATEGORIES.map((c) => ({ value: c, label: t(`expenses.categories.${c}` as TranslationKey) })),
        },
        { name: "title", label: t("expenses.titleLabel"), type: "text", required: true, wide: true },
        { name: "amountPaise", label: t("expenses.amount"), type: "money", required: true },
        {
          name: "method",
          label: t("payments.method"),
          type: "select",
          required: true,
          options: PAYMENT_METHODS.map((m) => ({ value: m, label: t(`payments.methods.${m}` as TranslationKey) })),
        },
        { name: "vendor", label: t("expenses.vendor"), type: "text", wide: true },
        { name: "notes", label: t("common.notes"), type: "textarea", wide: true },
      ]}
    />
  );
}

interface MoneySummary {
  from: string;
  to: string;
  incomePaise: number;
  refundsPaise: number;
  expensesPaise: number;
  netProfitPaise: number;
  pendingPaise: number;
  pendingCount: number;
  daily: { date: string; incomePaise: number; expensesPaise: number; netPaise: number }[];
  monthly: { month: string; incomePaise: number; expensesPaise: number; netPaise: number }[];
  history: { id: string; kind: "income" | "refund" | "expense"; amountPaise: number; signedPaise: number; method: string | null; date: string; atMs: number; detail: string; source: string; customerName: string | null; invoiceCode: string | null; repairId: string | null; category: string | null; vendor: string | null; title: string | null; byName: string }[];
  checkedAtMs: number;
}

type Period = "month" | "lastMonth" | "year" | "custom";

function periodRange(p: Period, custom: { from: string; to: string }): { from: string; to: string } {
  const today = toBusinessDateKey(new Date());
  const [y, m] = today.split("-").map(Number) as [number, number];
  const pad = (n: number) => String(n).padStart(2, "0");
  if (p === "month") return { from: `${y}-${pad(m)}-01`, to: today };
  if (p === "lastMonth") {
    const ly = m === 1 ? y - 1 : y;
    const lm = m === 1 ? 12 : m - 1;
    const last = new Date(Date.UTC(ly, lm, 0)).getUTCDate();
    return { from: `${ly}-${pad(lm)}-01`, to: `${ly}-${pad(lm)}-${pad(last)}` };
  }
  if (p === "year") {
    const sy = m === 12 ? y : y - 1;
    const sm = m === 12 ? 1 : m + 1;
    return { from: `${sy}-${pad(sm)}-01`, to: today };
  }
  return custom;
}

const DETAIL_LABEL: Record<string, string> = { advance: "Advance", payment: "Payment", final: "Final payment", correction: "Correction", refund: "Refund", reversal: "Reversal", cancelled: "Invoice cancelled", expense: "Expense", purchase: "Stock purchase" };

/**
 * Income & expenses: money actually received (each payment separately), refunds, expenses, net
 * profit, pending customer payments, date-wise and monthly totals and the full history. Numbers
 * come from the server and refresh automatically every 30 seconds, when you come back to the tab,
 * and right after you save something.
 */
export function AdminExpenses() {
  const { t, locale } = useI18n();
  const { ready, has, profile } = useReady();
  const canView = has("payments.view");
  const canCreate = has("payments.create");
  const isAdmin = profile?.role === "admin";

  const expensesState = useLiveCollection<ExpenseDoc>(
    ready && canView ? "expenses" : null,
    [orderBy("date", "desc")],
    [ready, canView],
  );
  const visibleExpenses = expensesState.data ? { ...expensesState, data: expensesState.data.filter((e) => !e.voided) } : expensesState;

  const [period, setPeriod] = useState<Period>("month");
  const [custom, setCustom] = useState(() => ({ from: toBusinessDateKey(new Date(Date.now() - 29 * 86_400_000)), to: toBusinessDateKey(new Date()) }));
  const range = periodRange(period, custom);
  const [tick, setTick] = useState(0);
  const [summary, setSummary] = useState<{ key: string; data: MoneySummary | null; error: string | null } | null>(null);
  const key = `${range.from}|${range.to}|${tick}`;
  const refresh = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!ready || !canView || range.from > range.to) return;
    let live = true;
    void runCommand<MoneySummary>("getMoneySummary", { from: range.from, to: range.to }).then((res) => {
      if (live) setSummary(res.ok ? { key, data: res.data, error: null } : { key, data: null, error: res.error.message });
    });
    return () => {
      live = false;
    };
  }, [ready, canView, key, range.from, range.to]);

  // Keep the numbers current: every 30 s while the page is visible, and when returning to the tab.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 30_000);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const sameRange = summary?.data && summary.data.from === range.from && summary.data.to === range.to ? summary.data : null;
  const m = sameRange;
  const money = (v: number | undefined) => (m ? <Money paise={v ?? 0} /> : <span className="skeleton-shimmer inline-block h-6 w-20 rounded bg-muted" />);
  const fmtDay = (d: string) => formatDate(`${d}T12:00:00+05:30`, locale);
  const fmtMonth = (k: string) => new Date(`${k}-15T12:00:00+05:30`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  return (
    <PortalPage
      title="Income & expenses"
      description="Money received, money spent and profit — worked out from actual payments, never from unpaid bills."
      actions={canCreate ? <NewExpenseDialog onSaved={refresh} /> : null}
    >
      {!ready ? null : !canView ? (
        <p className="text-sm text-muted-foreground">Only the admin can see income and expenses.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2" data-testid="money-period">
            {([["month", "This month"], ["lastMonth", "Last month"], ["year", "Last 12 months"], ["custom", "Choose dates"]] as const).map(([v, label]) => (
              <Button key={v} type="button" size="sm" variant={period === v ? "default" : "outline"} onClick={() => setPeriod(v)}>{label}</Button>
            ))}
            {period === "custom" ? (
              <span className="flex items-center gap-1.5">
                <Input type="date" className="h-9 w-auto" value={custom.from} max={custom.to} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} aria-label="From date" />
                <span className="text-xs text-muted-foreground">to</span>
                <Input type="date" className="h-9 w-auto" value={custom.to} min={custom.from} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} aria-label="To date" />
              </span>
            ) : null}
            <Button type="button" size="sm" variant="ghost" onClick={refresh} aria-label="Refresh"><RefreshCwIcon /></Button>
            {m ? <span className="text-xs text-muted-foreground">Updated {new Date(m.checkedAtMs).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span> : null}
          </div>
          {summary?.error && !m ? <p className="text-sm text-destructive">{summary.error}</p> : null}

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" data-testid="money-cards">
            <StatCard label="Total income" value={money(m?.incomePaise)} icon={IndianRupeeIcon} tone="green" hint={m && m.refundsPaise > 0 ? `After ₹${(m.refundsPaise / 100).toLocaleString("en-IN")} refunds` : "Money received"} testId="money-income" />
            <StatCard label="Total expenses" value={money(m?.expensesPaise)} icon={TrendingDownIcon} tone="amber" testId="money-expenses" />
            <StatCard label="Net profit" value={money(m?.netProfitPaise)} icon={TrendingUpIcon} tone={m && m.netProfitPaise < 0 ? "amber" : "blue"} hint="Income − expenses" testId="money-profit" />
            <StatCard label="Pending customer payments" value={money(m?.pendingPaise)} icon={ClockIcon} tone="navy" hint={m ? `${m.pendingCount} unpaid bill${m.pendingCount === 1 ? "" : "s"} · not counted as income` : undefined} testId="money-pending" />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Monthly summary</CardTitle></CardHeader>
              <CardContent className="overflow-x-auto">
                <SummaryTable rows={(m?.monthly ?? []).map((r) => ({ key: r.month, label: fmtMonth(r.month), ...r }))} empty={m ? "No money records in this period." : "Loading…"} testId="money-monthly" />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Date-wise</CardTitle></CardHeader>
              <CardContent className="max-h-80 overflow-auto">
                <SummaryTable rows={(m?.daily ?? []).map((r) => ({ key: r.date, label: fmtDay(r.date), ...r }))} empty={m ? "No money records in this period." : "Loading…"} testId="money-daily" />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
              <CardTitle className="text-base">Payment history</CardTitle>
              {isAdmin ? (
                <CommandButton command="syncMoneyRecords" input={{}} label="Add older payments" variant="ghost" success="Older payments and expenses added" onDone={refresh} confirm="Add money records for payments and expenses saved before this page existed? Records already added are skipped." testId="money-sync" />
              ) : null}
            </CardHeader>
            <CardContent className="p-0">
              {!m ? (
                <div className="space-y-2 p-4">{Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton-shimmer h-10 rounded bg-muted" />)}</div>
              ) : m.history.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">No payments or expenses in this period.</p>
              ) : (
                <ul className="divide-y divide-border" data-testid="money-history">
                  {m.history.map((h) => (
                    <li key={h.id} className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{h.kind === "expense" ? (h.title ?? "Expense") : (h.customerName || "Customer")} <span className="font-normal text-muted-foreground">· {DETAIL_LABEL[h.detail] ?? h.detail}</span></p>
                        <p className="truncate text-xs text-muted-foreground">
                          {fmtDay(h.date)}
                          {h.invoiceCode ? ` · ${h.invoiceCode}` : ""}
                          {h.repairId ? ` · ${h.repairId}` : ""}
                          {h.vendor ? ` · ${h.vendor}` : ""}
                          {h.method ? ` · ${t(`payments.methods.${h.method}` as TranslationKey)}` : ""}
                          {h.byName ? ` · by ${h.byName}` : ""}
                        </p>
                      </div>
                      <span className={cn("shrink-0 font-semibold tabular-nums", h.signedPaise < 0 ? "text-destructive" : "text-success")}>{h.signedPaise < 0 ? "−" : "+"}<Money paise={h.amountPaise} /></span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <h2 className="pt-2 text-base font-semibold">Expenses</h2>
      <LiveTable
        testId="expenses-table"
        state={visibleExpenses}
        csvName="expenses"
        initialSort={{ id: "date", desc: true }}
        searchText={(e) => `${e.title} ${e.vendor ?? ""} ${e.category} ${e.notes ?? ""}`}
        statusFilter={{
          label: t("fields.category"),
          options: EXPENSE_CATEGORIES.map((c) => ({ value: c, label: t(`expenses.categories.${c}` as TranslationKey) })),
          get: (e) => e.category,
        }}
        empty={{ icon: WalletIcon, title: t("expenses.empty") }}
        columns={[
          {
            id: "date",
            header: t("fields.date"),
            cell: (e) => formatDate(`${e.date}T12:00:00+05:30`, locale),
            value: (e) => e.date,
            sortable: true,
          },
          {
            id: "title",
            header: t("expenses.titleLabel"),
            cell: (e) => (
              <div>
                <p className="font-medium">{e.title}</p>
                {e.vendor ? <p className="text-xs text-muted-foreground">{e.vendor}</p> : null}
              </div>
            ),
            value: (e) => e.title,
            sortable: true,
          },
          {
            id: "category",
            header: t("fields.category"),
            cell: (e) => <Badge tone="neutral">{t(`expenses.categories.${e.category}` as TranslationKey)}</Badge>,
            value: (e) => e.category,
          },
          {
            id: "method",
            header: t("payments.method"),
            cell: (e) => t(`payments.methods.${e.method}` as TranslationKey),
            value: (e) => e.method,
          },
          {
            id: "amount",
            header: t("expenses.amount"),
            cell: (e) => <Money paise={e.amountPaise} />,
            value: (e) => e.amountPaise / 100,
            sortable: true,
          },
          {
            id: "actions",
            header: t("common.actions"),
            cell: (e) =>
              isAdmin ? (
                <ActionDialog
                  command="deleteExpense"
                  title={t("expenses.deleteTitle")}
                  description={t("expenses.deleteHint", { title: e.title })}
                  triggerLabel="Remove"
                  triggerVariant="ghost"
                  schema={S.deleteExpenseSchema}
                  extra={{ expenseId: e.id }}
                  success={t("expenses.deleted")}
                  fields={[{ name: "reason", label: t("common.reason"), type: "text", required: true }]}
                />
              ) : null,
          },
        ]}
      />
        </>
      )}
    </PortalPage>
  );
}

function SummaryTable({ rows, empty, testId }: { rows: { key: string; label: string; incomePaise: number; expensesPaise: number; netPaise: number }[]; empty: string; testId: string }) {
  if (!rows.length) return <p className="py-3 text-sm text-muted-foreground">{empty}</p>;
  return (
    <table className="w-full text-sm" data-testid={testId}>
      <thead>
        <tr className="text-left text-xs text-muted-foreground">
          <th className="py-1.5 font-medium">Period</th>
          <th className="py-1.5 text-right font-medium">Income</th>
          <th className="py-1.5 text-right font-medium">Expenses</th>
          <th className="py-1.5 text-right font-medium">Profit</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map((r) => (
          <tr key={r.key}>
            <td className="py-1.5">{r.label}</td>
            <td className="py-1.5 text-right tabular-nums"><Money paise={r.incomePaise} /></td>
            <td className="py-1.5 text-right tabular-nums"><Money paise={r.expensesPaise} /></td>
            <td className={cn("py-1.5 text-right font-semibold tabular-nums", r.netPaise < 0 && "text-destructive")}><Money paise={r.netPaise} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
