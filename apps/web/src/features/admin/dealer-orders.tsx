"use client";

import { DEALER_ORDER_STATUSES } from "@lsc/constants";
import type { DealerOrderDoc } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy } from "firebase/firestore";
import { ShoppingCartIcon } from "lucide-react";
import { useState } from "react";
import { ActionDialog } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { DetailDrawer, DetailList } from "@/components/dialogs/detail-drawer";
import { Badge } from "@/components/ui/badge";
import { DealerOrderStatusBadge } from "@/features/dealer/portal";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { useReady } from "./operations";

export function AdminDealerOrders() {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const canView = has("dealers.view");
  const state = useLiveCollection<DealerOrderDoc>(ready && canView ? "dealerOrders" : null, [orderBy("createdAt", "desc")], [ready, canView]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = (state.data ?? []).find((o) => o.id === selectedId) ?? null;

  return (
    <PortalPage title={t("nav.items.dealerOrders")} description={t("dealerOrders.adminHint")}>
      <LiveTable
        testId="admin-dealer-orders"
        state={state}
        csvName="dealer-orders"
        searchText={(o) => `${o.code} ${o.dealerName} ${o.itemTitle} ${o.sku ?? ""} ${o.invoiceRef ?? ""}`}
        statusFilter={{
          label: t("common.status"),
          options: DEALER_ORDER_STATUSES.map((st) => ({ value: st, label: t(`dealerOrders.status.${st}` as TranslationKey) })),
          get: (o) => o.status,
        }}
        onRowClick={(o) => setSelectedId(o.id)}
        empty={{ icon: ShoppingCartIcon, title: t("dealerOrders.empty") }}
        columns={[
          { id: "code", header: t("dealerOrders.orderId"), cell: (o) => <span className="font-mono text-xs">{o.code}</span>, value: (o) => o.code, sortable: true },
          { id: "dealer", header: t("nav.items.dealers"), cell: (o) => <span className="font-medium">{o.dealerName}</span>, value: (o) => o.dealerName, sortable: true },
          { id: "item", header: t("dealerOrders.itemName"), cell: (o) => o.itemTitle, value: (o) => o.itemTitle },
          { id: "qty", header: t("fields.quantity"), cell: (o) => <span className="tabular-nums">{o.quantity}</span>, value: (o) => o.quantity, sortable: true },
          { id: "quoted", header: t("dealerOrders.quotedTotal"), cell: (o) => (o.quotedTotalPaise !== null ? <Money paise={o.quotedTotalPaise} /> : "—"), value: (o) => (o.quotedTotalPaise ?? 0) / 100, sortable: true },
          { id: "status", header: t("common.status"), cell: (o) => <DealerOrderStatusBadge status={o.status} />, value: (o) => o.status, sortable: true },
          { id: "payment", header: t("dealerOrders.paymentStatus"), cell: (o) => <Badge tone={o.paymentStatus === "PAID" ? "success" : o.paymentStatus === "PARTIAL" ? "warning" : "neutral"}>{o.paymentStatus}</Badge>, value: (o) => o.paymentStatus },
          { id: "date", header: t("fields.date"), cell: (o) => (o.createdAt ? formatDate(o.createdAt.toDate(), locale) : ""), value: (o) => o.createdAt?.toMillis?.() ?? 0, sortable: true },
        ]}
      />

      {selected ? (
        <DetailDrawer open onOpenChange={(o) => !o && setSelectedId(null)} title={`${selected.code} · ${selected.dealerName}`} description={selected.itemTitle}>
          <div className="flex flex-wrap items-center gap-2">
            <DealerOrderStatusBadge status={selected.status} />
            <Badge tone={selected.paymentStatus === "PAID" ? "success" : selected.paymentStatus === "PARTIAL" ? "warning" : "neutral"}>
              {selected.paymentStatus}
            </Badge>
          </div>

          {has("dealers.manage") ? (
            <div className="flex flex-wrap gap-2">
              {["REQUESTED", "QUOTED"].includes(selected.status) ? (
                <ActionDialog
                  command="quoteDealerOrder"
                  title={t("dealerOrders.sendQuote")}
                  triggerLabel={t("dealerOrders.sendQuote")}
                  schema={S.quoteDealerOrderSchema}
                  extra={{ orderId: selected.id }}
                  initial={{
                    quotedUnitPricePaise:
                      selected.quotedUnitPricePaise !== null && selected.quotedUnitPricePaise !== undefined
                        ? (selected.quotedUnitPricePaise / 100).toFixed(2)
                        : selected.listUnitPricePaise !== null && selected.listUnitPricePaise !== undefined
                          ? (selected.listUnitPricePaise / 100).toFixed(2)
                          : "",
                    quoteNotes: selected.quoteNotes ?? "",
                  }}
                  success={t("common.saved")}
                  fields={[
                    { name: "quotedUnitPricePaise", label: t("dealerOrders.quotedUnit"), type: "money", required: true },
                    { name: "quoteNotes", label: t("dealerOrders.quoteNotes"), type: "textarea" },
                  ]}
                />
              ) : null}
              <ActionDialog
                command="updateDealerOrderStatus"
                title={t("dealerOrders.updateStatus")}
                triggerLabel={t("dealerOrders.updateStatus")}
                triggerVariant="outline"
                schema={S.updateDealerOrderStatusSchema}
                extra={{ orderId: selected.id }}
                initial={{
                  status: selected.status,
                  paymentStatus: selected.paymentStatus,
                  invoiceRef: selected.invoiceRef ?? "",
                  statusNote: selected.statusNote ?? "",
                }}
                success={t("common.saved")}
                fields={[
                  { name: "status", label: t("common.status"), type: "select", required: true, options: DEALER_ORDER_STATUSES.map((st) => ({ value: st, label: t(`dealerOrders.status.${st}` as TranslationKey) })) },
                  { name: "paymentStatus", label: t("dealerOrders.paymentStatus"), type: "select", options: [{ value: "UNPAID", label: "UNPAID" }, { value: "PARTIAL", label: "PARTIAL" }, { value: "PAID", label: "PAID" }] },
                  { name: "invoiceRef", label: t("dealerOrders.invoiceRef"), type: "text" },
                  { name: "statusNote", label: t("common.notes"), type: "textarea" },
                ]}
              />
            </div>
          ) : null}

          <DetailList
            items={[
              { label: t("nav.items.dealers"), value: selected.dealerName },
              { label: t("dealerOrders.itemName"), value: selected.itemTitle },
              { label: "SKU", value: selected.sku ?? "—" },
              { label: t("fields.quantity"), value: selected.quantity },
              { label: t("dealerOrders.quotedUnit"), value: selected.quotedUnitPricePaise !== null ? <Money paise={selected.quotedUnitPricePaise} /> : "—" },
              { label: t("dealerOrders.quotedTotal"), value: selected.quotedTotalPaise !== null ? <Money paise={selected.quotedTotalPaise} /> : "—" },
              { label: t("dealerOrders.quoteNotes"), value: selected.quoteNotes ?? "—" },
              { label: t("common.notes"), value: selected.requestedNotes ?? "—" },
              { label: t("dealerOrders.invoiceRef"), value: selected.invoiceRef ?? "—" },
              { label: t("fields.date"), value: selected.createdAt ? formatDateTime(selected.createdAt.toDate(), locale) : "—" },
            ]}
          />
        </DetailDrawer>
      ) : null}
    </PortalPage>
  );
}
