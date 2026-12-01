"use client";

import {
  DEALER_ORDER_STATUSES,
  DEFAULT_DEALER_PERMISSIONS,
  INVENTORY_CATEGORIES,
  PROBLEM_CATEGORIES,
  SUPPORTED_LOCALES,
  type DealerOrderStatus,
  type DealerPermission,
  type DealerTxnType,
} from "@lsc/constants";
import type {
  DealerOrderDoc,
  DealerProfile,
  DealerSubmissionDoc,
  DealerTransactionDoc,
  EstimateDoc,
  InventoryItemDoc,
  InvoiceDoc,
  RefurbishedListingDoc,
  ServiceJobDoc,
  TimelineEvent,
} from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy, where } from "firebase/firestore";
import {
  ArrowLeftIcon,
  CheckIcon,
  FileDownIcon,
  FileTextIcon,
  LaptopIcon,
  PackageIcon,
  PlusIcon,
  ReceiptIcon,
  SendIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  StoreIcon,
  WalletIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { SchemaForm } from "@/components/app/schema-form";
import { Timeline } from "@/components/app/timeline";
import { DetailDrawer, DetailList } from "@/components/dialogs/detail-drawer";
import { StatCard } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/feedback/empty-state";
import { ServiceStatusBadge, SubmissionStatusBadge } from "@/components/feedback/status-badge";
import { Badge } from "@/components/ui/badge";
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
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDate, formatDateTime, formatPhone } from "@/lib/utils/format";

const ORDER_STATUS_TONE: Record<DealerOrderStatus, "info" | "warning" | "success" | "danger" | "neutral"> = {
  REQUESTED: "info",
  QUOTED: "warning",
  APPROVED: "info",
  CONFIRMED: "info",
  DISPATCHED: "warning",
  DELIVERED: "success",
  REJECTED: "danger",
  CANCELLED: "neutral",
};

export function DealerOrderStatusBadge({ status }: { status: DealerOrderStatus }) {
  const { t } = useI18n();
  return <Badge tone={ORDER_STATUS_TONE[status] ?? "neutral"}>{t(`dealerOrders.status.${status}` as TranslationKey)}</Badge>;
}

function useDealer() {
  const { profile } = useAuth();
  const did = profile?.dealerId ?? null;
  const dealerPerms = Array.isArray(profile?.dealerPermissions)
    ? profile.dealerPermissions
    : [...DEFAULT_DEALER_PERMISSIONS];
  const canDealer = (perm: DealerPermission, liveDealer?: DealerProfile | null) => {
    if (!did) return false;
    if (liveDealer) {
      if (liveDealer.status !== "active") return false;
      if (Array.isArray(liveDealer.dealerPermissions)) {
        return liveDealer.dealerPermissions.includes(perm);
      }
      return DEFAULT_DEALER_PERMISSIONS.includes(perm);
    }
    return dealerPerms.includes(perm);
  };
  return { did, ready: !!did, canDealer };
}

function useSubmissions() {
  const { did } = useDealer();
  return useLiveCollection<DealerSubmissionDoc>(did ? "dealerSubmissions" : null, [where("dealerId", "==", did ?? "-"), orderBy("createdAt", "desc")], [did]);
}

function useDealerOrders() {
  const { did } = useDealer();
  return useLiveCollection<DealerOrderDoc>(did ? "dealerOrders" : null, [where("dealerId", "==", did ?? "-"), orderBy("createdAt", "desc")], [did]);
}

function applyDiscount(paise: number, discountBps: number | undefined): number {
  const bps = Math.max(0, Math.min(10000, discountBps ?? 0));
  return Math.round((paise * (10000 - bps)) / 10000);
}

/* =============================== dashboard ================================= */

export function DealerDashboard() {
  const { t, locale } = useI18n();
  const { did } = useDealer();
  const dealer = useLiveDoc<DealerProfile>(did ? `dealerProfiles/${did}` : null, [did]);
  const subs = useSubmissions();
  const orders = useDealerOrders();
  const list = subs.data ?? [];
  const orderList = orders.data ?? [];
  const n = (st: string[]) => list.filter((s) => st.includes(s.status)).length;
  const openOrders = orderList.filter((o) => ["REQUESTED", "QUOTED", "APPROVED", "CONFIRMED", "DISPATCHED"].includes(o.status)).length;
  const quotedOrders = orderList.filter((o) => o.status === "QUOTED").length;

  return (
    <PortalPage
      title={dealer.data?.businessName ?? t("nav.items.dashboard")}
      description={dealer.data ? `${dealer.data.code} · ${dealer.data.ownerName}` : undefined}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/dealer/catalogue"><ShoppingBagIcon /> {t("nav.items.catalogue")}</Link>
          </Button>
          <Button asChild>
            <Link href="/dealer/submit-laptop"><SendIcon /> {t("nav.items.submitLaptop")}</Link>
          </Button>
        </div>
      }
    >
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label={t("dealerPortal.total")} value={list.length} icon={LaptopIcon} tone="blue" />
        <StatCard label={t("dealerPortal.inService")} value={n(["CONVERTED_TO_SERVICE", "ACCEPTED"])} icon={StoreIcon} tone="navy" />
        <StatCard label={t("dealerOrders.activeOrders")} value={openOrders} icon={ShoppingCartIcon} tone="blue" />
        <StatCard label={t("dealerOrders.pendingQuotes")} value={quotedOrders} icon={FileTextIcon} tone="amber" />
        <StatCard testId="dealer-balance" label={t("dealers.balance")} value={<Money paise={dealer.data?.balancePaise ?? 0} />} icon={WalletIcon} tone="green" />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>{t("dealerPortal.recent")}</CardTitle>
            <Button asChild size="sm" variant="link"><Link href="/dealer/submissions">{t("common.viewAll")}</Link></Button>
          </CardHeader>
          <CardContent>
            {list.length === 0 ? (
              <EmptyState size="compact" icon={LaptopIcon} title={t("submissions.empty")} action={<Button asChild size="sm"><Link href="/dealer/submit-laptop">{t("nav.items.submitLaptop")}</Link></Button>} />
            ) : (
              <ul className="divide-y divide-border">
                {list.slice(0, 6).map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <Link href={`/dealer/submissions/${s.id}`} className="font-mono text-xs text-primary hover:underline">{s.code}</Link>
                    <span className="flex-1 truncate">{s.endCustomerName} · {s.laptop.brand} {s.laptop.model}</span>
                    <span className="hidden text-xs text-muted-foreground sm:inline">{s.createdAt ? formatDate(s.createdAt.toDate(), locale) : ""}</span>
                    {s.serviceStatus ? <ServiceStatusBadge status={s.serviceStatus} /> : <SubmissionStatusBadge status={s.status} />}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>{t("dealerOrders.recentOrders")}</CardTitle>
            <Button asChild size="sm" variant="link"><Link href="/dealer/orders">{t("common.viewAll")}</Link></Button>
          </CardHeader>
          <CardContent>
            {orderList.length === 0 ? (
              <EmptyState size="compact" icon={ShoppingCartIcon} title={t("dealerOrders.empty")} action={<Button asChild size="sm"><Link href="/dealer/catalogue">{t("nav.items.catalogue")}</Link></Button>} />
            ) : (
              <ul className="divide-y divide-border">
                {orderList.slice(0, 6).map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <Link href="/dealer/orders" className="font-mono text-xs text-primary hover:underline">{o.code}</Link>
                    <span className="flex-1 truncate">{o.quantity} × {o.itemTitle}</span>
                    {o.quotedTotalPaise !== null ? <span className="font-medium tabular-nums"><Money paise={o.quotedTotalPaise} /></span> : null}
                    <DealerOrderStatusBadge status={o.status} />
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

/* =============================== catalogue ================================= */

export function DealerCatalogue() {
  const { t } = useI18n();
  const { did, canDealer } = useDealer();
  const dealer = useLiveDoc<DealerProfile>(did ? `dealerProfiles/${did}` : null, [did]);
  const canViewCatalogue = canDealer("dealer.catalogue.view", dealer.data);
  const catalogue = useLiveCollection<RefurbishedListingDoc>(
    did && canViewCatalogue ? "refurbishedListings" : null,
    [where("status", "==", "available"), orderBy("updatedAt", "desc")],
    [did, canViewCatalogue],
  );
  const discountBps = dealer.data?.discountBps ?? 0;

  return (
    <PortalPage
      title={t("nav.items.catalogue")}
      description={t("dealerOrders.catalogueHint")}
      actions={
        <Button asChild variant="outline">
          <Link href="/dealer/orders"><ShoppingCartIcon /> {t("nav.items.orders")}</Link>
        </Button>
      }
    >
      <LiveTable
        testId="dealer-catalogue"
        state={catalogue}
        csvName="dealer-catalogue"
        searchText={(l) => `${l.brand} ${l.model} ${l.processor ?? ""} ${l.ramGb ? `${l.ramGb}GB` : ""} ${l.storage ?? ""}`}
        empty={{ icon: ShoppingBagIcon, title: t("dealerOrders.noCatalogue") }}
        columns={[
          { id: "laptop", header: t("fields.laptop"), cell: (l) => <span className="font-medium">{l.brand} {l.model}</span>, value: (l) => `${l.brand} ${l.model}`, sortable: true },
          {
            id: "specs",
            header: t("refurbished.specs"),
            cell: (l) => (
              <span className="text-xs text-muted-foreground">
                {[l.processor, l.ramGb ? `${l.ramGb}GB RAM` : null, l.storage].filter(Boolean).join(" · ") || "—"}
              </span>
            ),
            value: (l) => [l.processor, l.ramGb ? `${l.ramGb}GB` : null, l.storage].filter(Boolean).join(" "),
          },
          { id: "grade", header: t("refurbished.grade"), cell: (l) => <Badge tone="outline">Grade {l.grade}</Badge>, value: (l) => l.grade },
          { id: "warranty", header: t("refurbished.warrantyMonths"), cell: (l) => `${l.warrantyMonths}m`, value: (l) => l.warrantyMonths },
          { id: "list", header: t("dealerOrders.retailPrice"), cell: (l) => <Money paise={l.pricePaise} />, value: (l) => l.pricePaise / 100, sortable: true },
          {
            id: "dealerPrice",
            header: t("dealerOrders.dealerEstimate"),
            cell: (l) => <span className="font-semibold text-primary"><Money paise={applyDiscount(l.pricePaise, discountBps)} /></span>,
            value: (l) => applyDiscount(l.pricePaise, discountBps) / 100,
          },
          {
            id: "action",
            header: "",
            cell: (l) => (
              <ActionDialog
                command="createDealerOrder"
                title={t("dealerOrders.requestQuote")}
                triggerLabel={t("dealerOrders.requestQuote")}
                triggerVariant="outline"
                triggerSize="sm"
                idempotent
                schema={S.createDealerOrderSchema}
                extra={{
                  kind: "refurbished",
                  itemId: l.id,
                  itemTitle: `${l.brand} ${l.model}${l.processor || l.ramGb || l.storage ? ` (${[l.processor, l.ramGb ? `${l.ramGb}GB` : null, l.storage].filter(Boolean).join(", ")})` : ""}`,
                }}
                initial={{ quantity: 1 }}
                success={(d: { code: string }) => t("dealerOrders.created", { code: d.code })}
                fields={[
                  { name: "quantity", label: t("fields.quantity"), type: "number", required: true },
                  { name: "requestedNotes", label: t("common.notes"), type: "textarea" },
                ]}
              />
            ),
          },
        ]}
      />
    </PortalPage>
  );
}

/* =============================== inventory ================================= */

export function DealerInventory() {
  const { t } = useI18n();
  const { did, canDealer } = useDealer();
  const dealer = useLiveDoc<DealerProfile>(did ? `dealerProfiles/${did}` : null, [did]);
  const canViewInventory = canDealer("dealer.inventory.view", dealer.data);
  const items = useLiveCollection<InventoryItemDoc>(
    did && canViewInventory ? "inventoryItems" : null,
    [where("active", "==", true), orderBy("name", "asc")],
    [did, canViewInventory],
  );
  const discountBps = dealer.data?.discountBps ?? 0;

  return (
    <PortalPage
      title={t("nav.items.dealerInventory")}
      description={t("dealerOrders.inventoryHint")}
      actions={
        <Button asChild variant="outline">
          <Link href="/dealer/orders"><ShoppingCartIcon /> {t("nav.items.orders")}</Link>
        </Button>
      }
    >
      <LiveTable
        testId="dealer-inventory"
        state={items}
        csvName="dealer-inventory"
        searchText={(i) => `${i.name} ${i.sku} ${i.category} ${i.brand ?? ""} ${(i.compatibleModels ?? []).join(" ")}`}
        statusFilter={{
          label: t("fields.category"),
          options: INVENTORY_CATEGORIES.map((c) => ({ value: c, label: c.charAt(0).toUpperCase() + c.slice(1) })),
          get: (i) => i.category,
        }}
        empty={{ icon: PackageIcon, title: t("inventory.none") }}
        columns={[
          { id: "sku", header: "SKU", cell: (i) => <span className="font-mono text-xs">{i.sku}</span>, value: (i) => i.sku, sortable: true },
          { id: "name", header: t("common.name"), cell: (i) => <span className="font-medium">{i.name}</span>, value: (i) => i.name, sortable: true },
          { id: "category", header: t("fields.category"), cell: (i) => <span className="capitalize">{i.category}</span>, value: (i) => i.category },
          {
            id: "avail",
            header: t("dealerOrders.availability"),
            cell: (i) => {
              const available = Math.max(0, (i.stock ?? 0) - (i.reserved ?? 0));
              return (
                <Badge tone={available > i.minStock ? "success" : available > 0 ? "warning" : "danger"}>
                  {available > 0 ? t("dealerOrders.inStock", { count: available }) : t("dealerOrders.outOfStock")}
                </Badge>
              );
            },
            value: (i) => Math.max(0, (i.stock ?? 0) - (i.reserved ?? 0)),
            sortable: true,
          },
          {
            id: "price",
            header: t("dealerOrders.dealerEstimate"),
            cell: (i) => <Money paise={applyDiscount(i.sellingPricePaise, discountBps)} />,
            value: (i) => applyDiscount(i.sellingPricePaise, discountBps) / 100,
            sortable: true,
          },
          {
            id: "request",
            header: "",
            cell: (i) => (
              <ActionDialog
                command="createDealerOrder"
                title={t("dealerOrders.requestStock")}
                triggerLabel={t("dealerOrders.requestStock")}
                triggerVariant="outline"
                triggerSize="sm"
                idempotent
                schema={S.createDealerOrderSchema}
                extra={{
                  kind: "inventory_part",
                  itemId: i.id,
                  itemTitle: i.name,
                  sku: i.sku,
                }}
                initial={{ quantity: 1 }}
                success={(d: { code: string }) => t("dealerOrders.created", { code: d.code })}
                fields={[
                  { name: "quantity", label: t("fields.quantity"), type: "number", required: true },
                  { name: "requestedNotes", label: t("common.notes"), type: "textarea" },
                ]}
              />
            ),
          },
        ]}
      />
    </PortalPage>
  );
}

/* =========================== orders & quotations =========================== */

export function DealerOrders() {
  const { t, locale } = useI18n();
  const orders = useDealerOrders();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = (orders.data ?? []).find((o) => o.id === selectedId) ?? null;
  const respond = useCommand("respondDealerOrder", { success: t("common.saved") });

  return (
    <PortalPage
      title={t("nav.items.orders")}
      description={t("dealerOrders.ordersHint")}
      actions={
        <ActionDialog
          command="createDealerOrder"
          title={t("dealerOrders.newRequest")}
          triggerLabel={<><PlusIcon /> {t("dealerOrders.newRequest")}</>}
          idempotent
          schema={S.createDealerOrderSchema}
          extra={{ kind: "custom_request" }}
          initial={{ quantity: 1 }}
          success={(d: { code: string }) => t("dealerOrders.created", { code: d.code })}
          fields={[
            { name: "itemTitle", label: t("dealerOrders.itemName"), type: "text", required: true },
            { name: "sku", label: "SKU / Part No.", type: "text" },
            { name: "quantity", label: t("fields.quantity"), type: "number", required: true },
            { name: "requestedNotes", label: t("common.notes"), type: "textarea" },
          ]}
        />
      }
    >
      <LiveTable
        testId="dealer-orders-table"
        state={orders}
        csvName="dealer-orders"
        searchText={(o) => `${o.code} ${o.itemTitle} ${o.sku ?? ""} ${o.invoiceRef ?? ""}`}
        statusFilter={{
          label: t("common.status"),
          options: DEALER_ORDER_STATUSES.map((st) => ({ value: st, label: t(`dealerOrders.status.${st}` as TranslationKey) })),
          get: (o) => o.status,
        }}
        onRowClick={(o) => setSelectedId(o.id)}
        empty={{ icon: ShoppingCartIcon, title: t("dealerOrders.empty") }}
        columns={[
          { id: "code", header: t("dealerOrders.orderId"), cell: (o) => <span className="font-mono text-xs">{o.code}</span>, value: (o) => o.code, sortable: true },
          { id: "item", header: t("dealerOrders.itemName"), cell: (o) => <span className="font-medium">{o.itemTitle}</span>, value: (o) => o.itemTitle, sortable: true },
          { id: "qty", header: t("fields.quantity"), cell: (o) => <span className="tabular-nums">{o.quantity}</span>, value: (o) => o.quantity, sortable: true },
          {
            id: "quote",
            header: t("dealerOrders.quotedTotal"),
            cell: (o) => (o.quotedTotalPaise !== null ? <Money paise={o.quotedTotalPaise} /> : o.listUnitPricePaise !== null ? <span className="text-muted-foreground">~<Money paise={o.listUnitPricePaise * o.quantity} /></span> : "—"),
            value: (o) => (o.quotedTotalPaise ?? 0) / 100,
            sortable: true,
          },
          { id: "status", header: t("common.status"), cell: (o) => <DealerOrderStatusBadge status={o.status} />, value: (o) => o.status, sortable: true },
          { id: "payment", header: t("dealerOrders.paymentStatus"), cell: (o) => <Badge tone={o.paymentStatus === "PAID" ? "success" : o.paymentStatus === "PARTIAL" ? "warning" : "neutral"}>{o.paymentStatus}</Badge>, value: (o) => o.paymentStatus },
          { id: "date", header: t("fields.date"), cell: (o) => (o.createdAt ? formatDate(o.createdAt.toDate(), locale) : ""), value: (o) => o.createdAt?.toMillis?.() ?? 0, sortable: true },
        ]}
      />

      {selected ? (
        <DetailDrawer open onOpenChange={(open) => !open && setSelectedId(null)} title={selected.code} description={selected.itemTitle}>
          <div className="flex flex-wrap items-center gap-2">
            <DealerOrderStatusBadge status={selected.status} />
            <Badge tone={selected.paymentStatus === "PAID" ? "success" : selected.paymentStatus === "PARTIAL" ? "warning" : "neutral"}>
              {selected.paymentStatus}
            </Badge>
          </div>

          {selected.status === "QUOTED" ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={respond.pending} onClick={() => void respond.run({ orderId: selected.id, decision: "approve" })}>
                <CheckIcon /> {t("dealerOrders.approveQuote")}
              </Button>
              <Button size="sm" variant="outline" disabled={respond.pending} onClick={() => void respond.run({ orderId: selected.id, decision: "reject" })}>
                <XIcon /> {t("dealerOrders.rejectQuote")}
              </Button>
            </div>
          ) : null}

          {["REQUESTED", "QUOTED"].includes(selected.status) ? (
            <CommandButton
              command="respondDealerOrder"
              input={{ orderId: selected.id, decision: "cancel" }}
              label={t("common.cancel")}
              success={t("common.saved")}
              variant="ghost"
              confirm={t("dealerOrders.cancelConfirm")}
            />
          ) : null}

          <DetailList
            items={[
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

/* =============================== invoices ================================== */

export function DealerInvoices() {
  const { t, locale } = useI18n();
  const { did, canDealer } = useDealer();
  const dealer = useLiveDoc<DealerProfile>(did ? `dealerProfiles/${did}` : null, [did]);
  const canViewInvoices = canDealer("dealer.invoices.view", dealer.data);
  const invoices = useLiveCollection<InvoiceDoc>(
    did && canViewInvoices ? "invoices" : null,
    [where("dealerId", "==", did ?? "-"), orderBy("createdAt", "desc")],
    [did, canViewInvoices],
  );

  return (
    <PortalPage title={t("nav.items.invoices")} description={t("dealerOrders.invoicesHint")}>
      <LiveTable
        testId="dealer-invoices"
        state={invoices}
        csvName="dealer-invoices"
        searchText={(inv) => `${inv.code} ${inv.serviceCode} ${inv.customerName} ${inv.laptop.brand} ${inv.laptop.model}`}
        empty={{ icon: ReceiptIcon, title: t("invoices.none") }}
        columns={[
          { id: "code", header: t("fields.invoiceId"), cell: (inv) => <span className="font-mono text-xs">{inv.code}</span>, value: (inv) => inv.code, sortable: true },
          { id: "service", header: t("fields.serviceId"), cell: (inv) => <span className="font-mono text-xs">{inv.serviceCode}</span>, value: (inv) => inv.serviceCode },
          { id: "customer", header: t("submissions.endCustomer"), cell: (inv) => inv.customerName, value: (inv) => inv.customerName },
          { id: "total", header: t("estimate.total"), cell: (inv) => <Money paise={inv.totalPaise} />, value: (inv) => inv.totalPaise / 100, sortable: true },
          { id: "balance", header: t("finance.balance"), cell: (inv) => <Money paise={inv.balancePaise} />, value: (inv) => inv.balancePaise / 100, sortable: true },
          {
            id: "payState",
            header: t("dealerOrders.paymentStatus"),
            cell: (inv) => (
              <Badge tone={inv.balancePaise <= 0 ? "success" : inv.paidPaise > 0 ? "warning" : "danger"}>
                {inv.balancePaise <= 0 ? "PAID" : inv.paidPaise > 0 ? "PARTIAL" : "UNPAID"}
              </Badge>
            ),
            value: (inv) => (inv.balancePaise <= 0 ? "PAID" : inv.paidPaise > 0 ? "PARTIAL" : "UNPAID"),
          },
          { id: "date", header: t("fields.date"), cell: (inv) => (inv.issuedAt ? formatDate(inv.issuedAt.toDate(), locale) : ""), value: (inv) => inv.issuedAt?.toMillis?.() ?? 0, sortable: true },
          {
            id: "pdf",
            header: "",
            cell: (inv) => (
              <Button asChild size="sm" variant="outline">
                <a href={`/api/invoices/${inv.id}`} target="_blank" rel="noreferrer"><FileDownIcon /> PDF</a>
              </Button>
            ),
          },
        ]}
      />
    </PortalPage>
  );
}

/* =============================== submit ==================================== */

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

/* ============================= submissions ================================= */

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

/* ================================ ledger =================================== */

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

/* ================================ profile ================================== */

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
