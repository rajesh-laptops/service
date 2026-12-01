"use client";

import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from "@lsc/constants";
import type { ExpenseDoc, PaymentDoc } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy, Timestamp, where } from "firebase/firestore";
import { IndianRupeeIcon, TrendingDownIcon, TrendingUpIcon, WalletIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { ActionDialog } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { StatCard } from "@/components/dashboard/stat-card";
import { Badge } from "@/components/ui/badge";
import { useReady } from "@/features/admin/operations";
import { newRequestId } from "@/lib/api/client";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDate, toBusinessDateKey } from "@/lib/utils/format";

function NewExpenseDialog() {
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
      onDone={() => setRequestId(newRequestId())}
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

export function AdminExpenses() {
  const { t, locale } = useI18n();
  const { ready, has, profile } = useReady();
  const canView = has("payments.view");
  const canCreate = has("payments.create");
  const isAdmin = profile?.role === "admin";

  const monthPrefix = toBusinessDateKey(new Date()).slice(0, 7);
  const monthStart = useMemo(() => Timestamp.fromDate(new Date(`${monthPrefix}-01T00:00:00+05:30`)), [monthPrefix]);

  const expensesState = useLiveCollection<ExpenseDoc>(
    ready && canView ? "expenses" : null,
    [orderBy("date", "desc")],
    [ready, canView],
  );
  const paymentsState = useLiveCollection<PaymentDoc>(
    ready && canView ? "payments" : null,
    [where("createdAt", ">=", monthStart), orderBy("createdAt", "desc")],
    [ready, canView, monthPrefix],
    1000,
  );

  const expenses = expensesState.data ?? [];
  const payments = paymentsState.data ?? [];

  const totalExpensesPaise = expenses.reduce((sum, e) => sum + (e.amountPaise ?? 0), 0);
  const monthExpensesPaise = expenses
    .filter((e) => e.date?.startsWith(monthPrefix))
    .reduce((sum, e) => sum + (e.amountPaise ?? 0), 0);
  const monthPayments = payments.filter((p) => p.createdAt && toBusinessDateKey(p.createdAt.toDate()).startsWith(monthPrefix));
  const monthCollectedPaise = monthPayments
    .filter((p) => p.type === "PAYMENT")
    .reduce((sum, p) => sum + (p.amountPaise ?? 0), 0);
  const monthRefundedPaise = monthPayments
    .filter((p) => p.type === "REFUND" || p.type === "REVERSAL")
    .reduce((sum, p) => sum + (p.amountPaise ?? 0), 0);
  const monthRevenuePaise = monthCollectedPaise - monthRefundedPaise;
  const monthNetCashflowPaise = monthRevenuePaise - monthExpensesPaise;

  return (
    <PortalPage
      title={t("nav.items.expenses")}
      description={t("expenses.description")}
      actions={canCreate ? <NewExpenseDialog /> : null}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t("expenses.monthTotal")}
          value={<Money paise={monthExpensesPaise} />}
          hint={monthPrefix}
          icon={TrendingDownIcon}
          tone="amber"
        />
        <StatCard
          label={t("expenses.allTimeTotal")}
          value={<Money paise={totalExpensesPaise} />}
          icon={WalletIcon}
          tone="navy"
        />
        <StatCard
          label={t("expenses.revenueCollected")}
          value={<Money paise={monthRevenuePaise} />}
          hint={monthPrefix}
          icon={IndianRupeeIcon}
          tone="green"
        />
        <StatCard
          label={t("expenses.netCashflow")}
          value={<Money paise={monthNetCashflowPaise} />}
          hint={monthPrefix}
          icon={TrendingUpIcon}
          tone={monthNetCashflowPaise >= 0 ? "blue" : "amber"}
        />
      </div>

      <LiveTable
        testId="expenses-table"
        state={expensesState}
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
                  triggerLabel={t("common.delete")}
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
    </PortalPage>
  );
}
