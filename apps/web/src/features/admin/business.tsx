"use client";

import { Suspense } from "react";
import { PaymentDesk } from "@/features/payments/payment-desk";
import { BUSINESS_DEFAULTS } from "@/config/business";
import { INVENTORY_CATEGORIES, INVENTORY_TXN_TYPES, PAYMENT_METHODS, PAYMENT_TYPES, SUPPORTED_LOCALES } from "@lsc/constants";
import type { AuditLogDoc, BusinessSettingsDoc, InventoryItemDoc, InventoryTransactionDoc, InvoiceDoc, PaymentDoc, ReportResult, SupplierDoc } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy } from "firebase/firestore";
import { BarChart3Icon, DownloadIcon, FileDownIcon, HistoryIcon, IndianRupeeIcon, PackageIcon, PlayIcon, PrinterIcon, ReceiptIcon, RotateCcwIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { SchemaForm } from "@/components/app/schema-form";
import { EmptyState } from "@/components/feedback/empty-state";
import { ThemeSwitcher } from "@/components/navigation/theme-switcher";
import { LanguageSwitcher } from "@/components/navigation/language-switcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/features/auth/auth-provider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCommand } from "@/hooks/use-command";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { downloadCsv } from "@/lib/utils/csv";
import { formatDate, formatDateTime, toBusinessDateKey } from "@/lib/utils/format";
import { useReady } from "./operations";

/* ================================ payments ================================= */

export function AdminPayments() {
  const { t, locale } = useI18n();
  const { ready, profile, has } = useReady();
  const state = useLiveCollection<PaymentDoc>(ready ? "payments" : null, [orderBy("createdAt", "desc")], [ready]);
  const isAdmin = profile?.role === "admin";
  return (
    <PortalPage title={t("nav.items.payments")} description={t("paymentDesk.description")}>
      {has("payments.create") ? <Suspense><PaymentDesk /></Suspense> : null}
      <h2 className="pt-2 text-sm font-semibold text-muted-foreground">{t("paymentDesk.allPayments")}</h2>
      <LiveTable
        testId="payments-table"
        state={state}
        csvName="payments"
        searchText={(p) => `${p.code} ${p.serviceCode} ${p.reference ?? ""}`}
        statusFilter={{ label: t("fields.type"), options: PAYMENT_TYPES.map((x) => ({ value: x, label: t(`payments.types.${x}`) })), get: (p) => p.type }}
        empty={{ icon: IndianRupeeIcon, title: t("payments.none") }}
        columns={[
          { id: "code", header: t("fields.paymentId"), cell: (p) => <span className="font-mono text-xs">{p.code}</span>, value: (p) => p.code, sortable: true },
          { id: "service", header: t("fields.serviceId"), cell: (p) => <span className="font-mono text-xs">{p.serviceCode}</span>, value: (p) => p.serviceCode },
          { id: "type", header: t("fields.type"), cell: (p) => <Badge tone={p.type === "PAYMENT" ? "success" : "warning"}>{t(`payments.types.${p.type}`)}{p.reversed ? ` · ${t("payments.reversed")}` : ""}</Badge>, value: (p) => p.type },
          { id: "method", header: t("payments.method"), cell: (p) => t(`payments.methods.${p.method}`), value: (p) => p.method },
          { id: "amount", header: t("payments.amount"), cell: (p) => <Money paise={p.amountPaise} />, value: (p) => p.amountPaise / 100, sortable: true },
          { id: "by", header: t("payments.receivedBy"), cell: (p) => p.receivedBy?.name ?? "", value: (p) => p.receivedBy?.name ?? "" },
          { id: "date", header: t("fields.date"), cell: (p) => (p.createdAt ? formatDateTime(p.createdAt.toDate(), locale) : ""), value: (p) => p.createdAt?.toMillis?.() ?? 0, sortable: true },
          ...(isAdmin
            ? [{ id: "actions", header: t("common.actions"), cell: (p: PaymentDoc & { id: string }) => (p.type === "PAYMENT" && !p.reversed ? <ActionDialog command="createPaymentAdjustment" title={t("payments.reverse")} description={t("payments.reverseHint")} triggerLabel={t("payments.reverse")} triggerVariant="ghost" idempotent schema={S.reversalSchema} extra={{ paymentId: p.id }} success={t("common.saved")} fields={[{ name: "reason", label: t("common.reason"), type: "text", required: true }]} /> : null) }]
            : []),
        ]}
      />
    </PortalPage>
  );
}

/* ================================ invoices ================================= */

export function AdminInvoices({ embedded = false, serviceHref = (id: string) => `/admin/services/${id}` }: { embedded?: boolean; serviceHref?: (serviceId: string) => string } = {}) {
  const { t, locale } = useI18n();
  const { ready } = useReady();
  const state = useLiveCollection<InvoiceDoc>(ready ? "invoices" : null, [orderBy("createdAt", "desc")], [ready]);
  const table = (
      <LiveTable
        state={state}
        csvName="invoices"
        searchText={(i) => `${i.code} ${i.serviceCode} ${i.customerName}`}
        empty={{ icon: ReceiptIcon, title: t("invoices.none") }}
        columns={[
          { id: "code", header: t("fields.invoiceId"), cell: (i) => <span className="font-mono text-xs">{i.code}</span>, value: (i) => i.code, sortable: true },
          {
            id: "service",
            header: t("fields.serviceId"),
            cell: (i) => (
              <Link href={serviceHref(i.serviceId)} className="font-mono text-xs text-primary hover:underline" onClick={(e) => e.stopPropagation()}>
                {i.serviceCode}
              </Link>
            ),
            value: (i) => i.serviceCode,
          },
          { id: "customer", header: t("fields.customer"), cell: (i) => i.customerName, value: (i) => i.customerName, sortable: true },
          { id: "total", header: t("estimate.total"), cell: (i) => <Money paise={i.totalPaise} />, value: (i) => i.totalPaise / 100, sortable: true },
          { id: "balance", header: t("finance.balance"), cell: (i) => <Money paise={i.balancePaise} />, value: (i) => i.balancePaise / 100 },
          { id: "date", header: t("fields.date"), cell: (i) => (i.issuedAt ? formatDate(i.issuedAt.toDate(), locale) : ""), value: (i) => i.issuedAt?.toMillis?.() ?? 0, sortable: true },
          {
            id: "pdf",
            header: t("invoices.pdf"),
            cell: (i) => (
              <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                <Button asChild size="sm" variant="ghost" aria-label={`Download ${i.code}`}>
                  <a href={`/api/invoices/${i.id}?download=1`}><FileDownIcon /></a>
                </Button>
                <Button asChild size="sm" variant="ghost" aria-label={`Print ${i.code}`}>
                  <a href={`/api/invoices/${i.id}`} target="_blank" rel="noreferrer"><PrinterIcon /></a>
                </Button>
              </div>
            ),
          },
        ]}
      />
  );
  if (embedded) return table;
  return (
    <PortalPage title={t("nav.items.invoices")} description={t("invoices.description")}>
      {table}
    </PortalPage>
  );
}

/* ================================ inventory ================================ */

export function AdminInventory() {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const items = useLiveCollection<InventoryItemDoc>(ready ? "inventoryItems" : null, [orderBy("name")], [ready]);
  const txns = useLiveCollection<InventoryTransactionDoc>(ready ? "inventoryTransactions" : null, [orderBy("createdAt", "desc")], [ready], 300);
  const suppliers = useLiveCollection<SupplierDoc>(ready ? "suppliers" : null, [orderBy("name")], [ready]);
  const manage = has("inventory.manage");
  const lowStock = (items.data ?? []).filter((i) => i.active && i.stock - i.reserved <= i.minStock).length;
  return (
    <PortalPage title={t("nav.items.inventory")} description={t("inventory.description")} actions={manage ? (
      <>
        <ActionDialog command="createSupplier" title={t("inventory.addSupplier")} triggerLabel={t("inventory.addSupplier")} triggerVariant="outline" triggerSize="default" schema={S.supplierSchema} success={t("common.saved")} fields={[
          { name: "name", label: t("common.name"), type: "text", required: true },
          { name: "phone", label: t("common.phone"), type: "phone" },
          { name: "email", label: t("common.email"), type: "email" },
          { name: "address", label: t("common.address"), type: "text" },
        ]} />
        <ActionDialog command="createInventoryItem" title={t("inventory.addPart")} triggerLabel={t("inventory.addPart")} triggerTestId="add-part" triggerSize="default" wide schema={S.inventoryItemSchema} extra={{ compatibleModels: [] }} success={t("common.saved")} fields={[
          { name: "name", label: t("common.name"), type: "text", required: true },
          { name: "sku", label: t("inventory.sku"), type: "text", required: true },
          { name: "category", label: t("fields.category"), type: "select", required: true, options: INVENTORY_CATEGORIES.map((c) => ({ value: c, label: t(`inventory.categories.${c}`) })) },
          { name: "brand", label: t("fields.brand"), type: "text" },
          { name: "supplierId", label: t("inventory.supplier"), type: "select", options: (suppliers.data ?? []).map((s) => ({ value: s.id, label: s.name })) },
          { name: "location", label: t("inventory.location"), type: "text" },
          { name: "purchaseCostPaise", label: t("inventory.cost"), type: "money", required: true },
          { name: "sellingPricePaise", label: t("inventory.price"), type: "money", required: true },
          { name: "minStock", label: t("inventory.minStock"), type: "number", required: true },
        ]} initial={{ minStock: "1" }} />
      </>
    ) : null}>
      {lowStock ? <p className="rounded-lg border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning-soft-foreground" role="status">{t("inventory.lowStockBanner", { count: lowStock })}</p> : null}
      <Tabs defaultValue="items">
        <TabsList><TabsTrigger value="items">{t("inventory.items")}</TabsTrigger><TabsTrigger value="history">{t("inventory.history")}</TabsTrigger></TabsList>
        <TabsContent value="items" className="mt-4">
          <LiveTable
            testId="inventory-table"
            state={items}
            csvName="inventory"
            searchText={(i) => `${i.code} ${i.name} ${i.sku} ${i.brand ?? ""} ${i.category}`}
            empty={{ icon: PackageIcon, title: t("inventory.none") }}
            columns={[
              { id: "name", header: t("common.name"), cell: (i) => <div><p className="font-medium">{i.name}</p><p className="font-mono text-xs text-muted-foreground">{i.sku}</p></div>, value: (i) => i.name, sortable: true },
              { id: "category", header: t("fields.category"), cell: (i) => t(`inventory.categories.${i.category}` as TranslationKey), value: (i) => i.category },
              { id: "stock", header: t("inventory.available"), cell: (i) => <span className={i.stock - i.reserved <= i.minStock ? "font-semibold text-warning" : "font-semibold"}>{i.stock - i.reserved}</span>, value: (i) => i.stock - i.reserved, sortable: true },
              { id: "reserved", header: t("inventory.reserved"), cell: (i) => i.reserved, value: (i) => i.reserved },
              { id: "cost", header: t("inventory.cost"), cell: (i) => <Money paise={i.purchaseCostPaise} />, value: (i) => i.purchaseCostPaise / 100 },
              { id: "price", header: t("inventory.price"), cell: (i) => <Money paise={i.sellingPricePaise} />, value: (i) => i.sellingPricePaise / 100 },
              { id: "actions", header: t("common.actions"), cell: (i) => manage ? (
                <ActionDialog command="recordStockMovement" title={t("inventory.movement", { name: i.name })} triggerLabel={t("inventory.move")} triggerVariant="ghost" idempotent schema={S.stockMovementSchema} extra={{ itemId: i.id }} success={t("common.saved")} fields={[
                  { name: "type", label: t("fields.type"), type: "select", required: true, options: INVENTORY_TXN_TYPES.filter((x) => x !== "CONSUME").map((x) => ({ value: x, label: t(`inventory.txn.${x}`) })) },
                  { name: "quantity", label: t("parts.quantity"), type: "number", required: true },
                  { name: "unitCostPaise", label: t("inventory.unitCost"), type: "money" },
                  { name: "reason", label: t("common.reason"), type: "text" },
                ]} initial={{ type: "STOCK_IN", quantity: "1" }} />
              ) : null },
            ]}
          />
        </TabsContent>
        <TabsContent value="history" className="mt-4">
          <LiveTable
            state={txns}
            csvName="inventory-history"
            searchText={(x) => `${x.itemName} ${x.type} ${x.reason ?? ""}`}
            empty={{ icon: HistoryIcon, title: t("inventory.noHistory") }}
            columns={[
              { id: "date", header: t("fields.date"), cell: (x) => (x.createdAt ? formatDateTime(x.createdAt.toDate(), locale) : ""), value: (x) => x.createdAt?.toMillis?.() ?? 0, sortable: true },
              { id: "item", header: t("parts.item"), cell: (x) => x.itemName, value: (x) => x.itemName },
              { id: "type", header: t("fields.type"), cell: (x) => t(`inventory.txn.${x.type}`), value: (x) => x.type },
              { id: "qty", header: t("parts.quantity"), cell: (x) => x.quantity, value: (x) => x.quantity },
              { id: "after", header: t("inventory.stockAfter"), cell: (x) => x.stockAfter, value: (x) => x.stockAfter },
              { id: "by", header: t("fields.by"), cell: (x) => x.actor?.name ?? "", value: (x) => x.actor?.name ?? "" },
              { id: "reason", header: t("common.reason"), cell: (x) => x.reason ?? "", value: (x) => x.reason ?? "" },
            ]}
          />
        </TabsContent>
      </Tabs>
    </PortalPage>
  );
}

/* ================================= reports ================================= */

const REPORTS = ["bookings", "services", "technicians", "dealers", "revenue", "payments", "inventory", "whatsapp"] as const;

export function AdminReports() {
  const { t } = useI18n();
  const [type, setType] = useState<(typeof REPORTS)[number]>("services");
  const [from, setFrom] = useState(() => toBusinessDateKey(new Date(Date.now() - 29 * 86_400_000)));
  const [to, setTo] = useState(() => toBusinessDateKey(new Date()));
  const [result, setResult] = useState<ReportResult | null>(null);
  const { run, pending } = useCommand<ReportResult>("generateBusinessReport");
  return (
    <PortalPage title={t("nav.items.reports")} description={t("reports.description")}>
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3">
          <label className="grid grid-cols-1 gap-1 text-[13px] font-medium">{t("reports.type")}
            <Select value={type} onValueChange={(v) => setType(v as typeof type)}>
              <SelectTrigger className="w-56" data-testid="report-type"><SelectValue /></SelectTrigger>
              <SelectContent>{REPORTS.map((r) => <SelectItem key={r} value={r}>{t(`reports.types.${r}`)}</SelectItem>)}</SelectContent>
            </Select>
          </label>
          <label className="grid grid-cols-1 gap-1 text-[13px] font-medium">{t("common.from")}<Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="grid grid-cols-1 gap-1 text-[13px] font-medium">{t("common.to")}<Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
          <Button disabled={pending} data-testid="run-report" onClick={async () => { const r = await run({ type, from, to }); if (r.ok) setResult(r.data); }}>
            <PlayIcon /> {pending ? t("common.loading") : t("reports.run")}
          </Button>
          {result ? <Button variant="outline" onClick={() => downloadCsv(`report-${result.type}`, result.columns, result.rows)}><DownloadIcon /> {t("common.exportCsv")}</Button> : null}
        </CardContent>
      </Card>
      {!result ? <Card><EmptyState icon={BarChart3Icon} title={t("reports.prompt")} /></Card> : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="report-summary">
            {Object.entries(result.summary).map(([k, v]) => (
              <Card key={k} className="p-4"><p className="text-xs text-muted-foreground">{k}</p><p className="text-xl font-semibold tabular-nums">{v}</p></Card>
            ))}
          </div>
          {result.truncated ? <p className="text-xs text-warning">{t("reports.truncated")}</p> : null}
          <Card className="overflow-hidden">
            {result.rows.length === 0 ? <EmptyState icon={BarChart3Icon} title={t("reports.empty")} /> : (
              <div className="max-h-[560px] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted"><tr>{result.columns.map((c) => <th key={c} className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">{c}</th>)}</tr></thead>
                  <tbody>{result.rows.map((r, i) => <tr key={i} className="border-t border-border">{r.map((c, j) => <td key={j} className="px-3 py-1.5 whitespace-nowrap">{c}</td>)}</tr>)}</tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </PortalPage>
  );
}

/* ============================== activity logs ============================== */

export function AdminActivityLogs() {
  const { t, locale } = useI18n();
  const { ready } = useReady();
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const [showDeleted, setShowDeleted] = useState(false);
  const state = useLiveCollection<AuditLogDoc>(ready ? "auditLogs" : null, [orderBy("at", "desc")], [ready], 500);
  // Deleted entries are hidden (kept for the record); the admin can show and restore them.
  const filtered = state.data ? { ...state, data: state.data.filter((a) => (showDeleted ? a.hidden : !a.hidden)) } : state;
  return (
    <PortalPage
      title={t("nav.items.activityLogs")}
      description={t("audit.description")}
      actions={isAdmin ? (
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={showDeleted} onCheckedChange={setShowDeleted} data-testid="audit-show-deleted" />
          {t("audit.showDeleted")}
        </label>
      ) : null}
    >
      <LiveTable
        state={filtered}
        csvName="audit-log"
        searchText={(a) => `${a.action} ${a.summary} ${a.actor?.name ?? ""} ${a.targetId ?? ""} ${a.reason ?? ""}`}
        empty={{ icon: HistoryIcon, title: showDeleted ? t("audit.noneDeleted") : t("audit.none") }}
        columns={[
          { id: "at", header: t("fields.date"), cell: (a) => (a.at ? formatDateTime(a.at.toDate(), locale) : ""), value: (a) => a.at?.toMillis?.() ?? 0, sortable: true },
          { id: "actor", header: t("fields.by"), cell: (a) => <span>{a.actor?.name} <span className="text-xs text-muted-foreground">({a.actor?.role})</span></span>, value: (a) => a.actor?.name ?? "" },
          { id: "action", header: t("audit.action"), cell: (a) => <span className="font-mono text-xs">{a.action}</span>, value: (a) => a.action, sortable: true },
          { id: "summary", header: t("audit.summary"), cell: (a) => <span className="block max-w-md truncate" title={a.summary}>{a.summary}</span>, value: (a) => a.summary },
          { id: "reason", header: t("common.reason"), cell: (a) => (showDeleted && a.hiddenBy ? `${t("audit.deletedBy", { name: a.hiddenBy.name })}${a.hiddenReason ? ` · ${a.hiddenReason}` : ""}` : a.reason ?? ""), value: (a) => a.reason ?? "" },
          ...(isAdmin
            ? [{
                id: "actions",
                header: "",
                cell: (a: AuditLogDoc) =>
                  a.action === "audit.hide" || a.action === "audit.restore" ? null : a.hidden ? (
                    <CommandButton command="setAuditLogHidden" input={{ auditId: a.id, hidden: false }} label={<><RotateCcwIcon /> {t("audit.restore")}</>} success={t("audit.restored")} variant="outline" testId={`audit-restore-${a.id}`} />
                  ) : (
                    <CommandButton command="setAuditLogHidden" input={{ auditId: a.id, hidden: true }} label={<><Trash2Icon /> {t("common.delete")}</>} success={t("audit.deleted")} variant="ghost" confirm={t("audit.deleteConfirm")} testId={`audit-delete-${a.id}`} />
                  ),
                value: () => "",
              }]
            : []),
        ]}
      />
    </PortalPage>
  );
}

/* ================================= settings ================================ */

export function AdminSettings() {
  const { t } = useI18n();
  const { ready } = useReady();
  const doc = useLiveDoc<BusinessSettingsDoc>(ready ? "businessSettings/main" : null, [ready]);
  const { run } = useCommand("updateBusinessSettings", { success: t("settings.saved") });
  const s = doc.data;
  const save = async (input: Record<string, unknown>) => {
    await run(input);
  };
  if (doc.status === "loading") return <PortalPage title={t("nav.items.settings")}><Card><CardContent>{t("common.loading")}</CardContent></Card></PortalPage>;
  const p = s?.profile;
  const days = [0, 1, 2, 3, 4, 5, 6];
  return (
    <PortalPage title={t("nav.items.settings")} description={t("settings.description")} actions={<CommandButton command="rebuildDashboardAggregates" input={{}} label={t("settings.rebuild")} success={t("settings.rebuilt")} />}>
      <Tabs defaultValue="profile">
        <TabsList className="flex h-auto flex-wrap">
          {["profile", "hours", "booking", "finance", "numbering", "preferences"].map((x) => <TabsTrigger key={x} value={x}>{t(`settings.tabs.${x}` as TranslationKey)}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="profile" className="mt-4">
          <Card>
            <CardHeader><div><CardTitle>{t("settings.tabs.profile")}</CardTitle><CardDescription>{t("settings.profileHint")}</CardDescription></div></CardHeader>
            <CardContent>
              <SchemaForm testId="settings-profile" columns={2} schema={S.settingsUpdateSchema} submitLabel={t("common.saveChanges")}
                initial={{
                  "profile.businessName": p?.businessName ?? "Rajesh Laptop Repairs",
                  "profile.legalName": p?.legalName ?? "",
                  "profile.tagline": p?.tagline ?? "",
                  "profile.phone": p?.phone ?? "9182457516",
                  "profile.whatsappNumber": p?.whatsappNumber ?? "9182457516",
                  "profile.alternatePhone": p?.alternatePhone ?? "8184827166",
                  "profile.thirdPhone": p?.thirdPhone ?? "9959128316",
                  "profile.email": p?.email ?? "",
                  "profile.address": p?.address ?? "Ground Floor, Sai Shikara Plaza, Vemulawada Road, Mukarampura",
                  "profile.landmark": p?.landmark ?? "beside Jafri Masjid Lane, near Geetha Bhavan",
                  "profile.city": p?.city ?? "Karimnagar",
                  "profile.state": p?.state ?? "Telangana",
                  "profile.pincode": p?.pincode ?? "505001",
                  "profile.gstin": p?.gstin ?? "",
                  "profile.mapUrl": p?.mapUrl ?? BUSINESS_DEFAULTS.mapUrl,
                  "profile.mapEmbedUrl": p?.mapEmbedUrl ?? "",
                  "profile.youtubeUrl": p?.youtubeUrl ?? "https://www.youtube.com/@Rajeshlaptoprepairs",
                  "profile.facebookUrl": p?.facebookUrl ?? "",
                  "profile.instagramUrl": p?.instagramUrl ?? "",
                  "profile.linkedinUrl": p?.linkedinUrl ?? "",
                  "profile.xUrl": p?.xUrl ?? "",
                  "profile.telegramUrl": p?.telegramUrl ?? "",
                  "profile.shopNumber": p?.shopNumber ?? "",
                  "profile.shopNumberConfirmed": p?.shopNumberConfirmed ?? false,
                  "profile.defaultLocale": p?.defaultLocale ?? "en",
                }}
                extra={{ profile: { timezone: "Asia/Kolkata", currency: "INR" } }}
                onSubmit={save}
                fields={[
                  { name: "profile.businessName", label: t("settings.businessName"), type: "text", required: true },
                  { name: "profile.legalName", label: t("settings.legalName"), type: "text" },
                  { name: "profile.shopNumber", label: t("settings.shopNumber"), type: "text", description: "Default displayed publicly is Shop No. 10 & 11. Enter custom shop number here to override." },
                  { name: "profile.shopNumberConfirmed", label: "Use custom shop number override", type: "switch", description: "Enable to display the custom shop number entered above instead of Shop No. 10 & 11." },
                  { name: "profile.tagline", label: t("settings.tagline"), type: "text", wide: true },
                  { name: "profile.phone", label: t("common.phone"), type: "phone", required: true },
                  { name: "profile.whatsappNumber", label: t("settings.whatsappNumber"), type: "phone" },
                  { name: "profile.alternatePhone", label: t("settings.alternatePhone"), type: "phone" },
                  { name: "profile.thirdPhone", label: "Third Contact Number", type: "phone" },
                  { name: "profile.email", label: t("common.email"), type: "email", required: true },
                  { name: "profile.gstin", label: "GSTIN", type: "text" },
                  { name: "profile.address", label: t("common.address"), type: "text", required: true, wide: true },
                  { name: "profile.landmark", label: t("settings.landmark"), type: "text", wide: true },
                  { name: "profile.city", label: t("common.city"), type: "text", required: true },
                  { name: "profile.state", label: t("settings.state"), type: "text", required: true },
                  { name: "profile.pincode", label: t("settings.pincode"), type: "text", required: true },
                  { name: "profile.mapUrl", label: t("settings.mapUrl"), type: "text", wide: true },
                  { name: "profile.mapEmbedUrl", label: t("settings.mapEmbedUrl"), type: "text", wide: true, description: t("settings.mapEmbedHint") },
                  { name: "profile.youtubeUrl", label: "YouTube Channel URL", type: "text" },
                  { name: "profile.facebookUrl", label: "Facebook Page URL (Rajesh Laptop Repair)", type: "text" },
                  { name: "profile.instagramUrl", label: "Instagram", type: "text", description: "@handle or instagram.com link. Shown on the website only when filled in." },
                  { name: "profile.linkedinUrl", label: "LinkedIn", type: "text", description: "Company or profile link." },
                  { name: "profile.xUrl", label: "X (Twitter)", type: "text", description: "@handle or x.com link." },
                  { name: "profile.telegramUrl", label: "Telegram", type: "text", description: "@username or t.me link." },
                  { name: "profile.defaultLocale", label: t("settings.defaultLanguage"), type: "select", options: SUPPORTED_LOCALES.map((l) => ({ value: l, label: LOCALE_NATIVE_NAMES[l] })), required: true },
                ]} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="hours" className="mt-4">
          <Card><CardContent>
            <SchemaForm schema={S.settingsUpdateSchema} submitLabel={t("common.saveChanges")} columns={2}
              initial={Object.fromEntries(days.flatMap((d) => { const h = s?.workingHours?.find((x) => x.day === d); return [[`workingHours.${d}.open`, h?.open ?? true], [`workingHours.${d}.from`, h?.from ?? "10:00"], [`workingHours.${d}.to`, h?.to ?? "22:00"]]; }))}
              transform={(input) => {
                const wh = (input.workingHours ?? {}) as Record<string, { open: boolean; from: string; to: string }>;
                return { workingHours: days.map((d) => ({ day: d, open: !!wh[String(d)]?.open, from: wh[String(d)]?.from ?? "10:00", to: wh[String(d)]?.to ?? "22:00" })) };
              }}
              onSubmit={save}
              fields={days.flatMap((d) => [
                { name: `workingHours.${d}.open`, label: t(`weekdaysLong.${d}` as TranslationKey), type: "switch" as const },
                { name: `workingHours.${d}.from`, label: t("settings.opens"), type: "time" as const },
                { name: `workingHours.${d}.to`, label: t("settings.closes"), type: "time" as const },
              ])} />
          </CardContent></Card>
        </TabsContent>
        <TabsContent value="booking" className="mt-4">
          <Card><CardContent>
            <SchemaForm schema={S.settingsUpdateSchema} submitLabel={t("common.saveChanges")} columns={2}
              initial={{ "booking.maxPerSlot": String(s?.booking?.maxPerSlot ?? 4), "booking.maxDaysAhead": String(s?.booking?.maxDaysAhead ?? 30), slots: (s?.booking?.slots ?? []).join(", "), holidays: (s?.holidays ?? []).join(", ") }}
              transform={(input) => {
                const split = (v: unknown) => String(v ?? "").split(",").map((x) => x.trim()).filter(Boolean);
                return { booking: { ...(input.booking as object), slots: split(input.slots) }, holidays: split(input.holidays) };
              }}
              onSubmit={save}
              fields={[
                { name: "booking.maxPerSlot", label: t("settings.maxPerSlot"), type: "number", required: true },
                { name: "booking.maxDaysAhead", label: t("settings.maxDaysAhead"), type: "number", required: true },
                { name: "slots", label: t("settings.slots"), type: "text", wide: true, description: t("settings.slotsHint") },
                { name: "holidays", label: t("settings.holidays"), type: "text", wide: true, description: t("settings.holidaysHint") },
              ]} />
          </CardContent></Card>
        </TabsContent>
        <TabsContent value="finance" className="mt-4">
          <Card><CardContent>
            <SchemaForm schema={S.settingsUpdateSchema} submitLabel={t("common.saveChanges")} columns={2}
              initial={{ "tax.gstRateBps": String((s?.tax?.gstRateBps ?? 1800) / 100), "tax.taxLabel": s?.tax?.taxLabel ?? "GST", "tax.pricesIncludeTax": s?.tax?.pricesIncludeTax ?? false, "warranty.defaultDays": String(s?.warranty?.defaultDays ?? 90), "warranty.terms": s?.warranty?.terms ?? "", "payments.allowAdvance": s?.payments?.allowAdvance ?? false, invoiceTerms: s?.invoiceTerms ?? "" }}
              transform={(input) => {
                const i = input as { tax: { gstRateBps: number; taxLabel: string; pricesIncludeTax: boolean }; warranty: { defaultDays: number; terms?: string }; payments: { allowAdvance: boolean }; invoiceTerms?: string };
                return { tax: { ...i.tax, gstRateBps: Math.round(Number(i.tax.gstRateBps) * 100) }, warranty: i.warranty, payments: { allowAdvance: !!i.payments?.allowAdvance, methods: s?.payments?.methods ?? [...PAYMENT_METHODS] }, invoiceTerms: i.invoiceTerms };
              }}
              onSubmit={save}
              fields={[
                { name: "tax.gstRateBps", label: t("settings.gstRate"), type: "number", required: true },
                { name: "tax.taxLabel", label: t("settings.taxLabel"), type: "text", required: true },
                { name: "tax.pricesIncludeTax", label: t("settings.pricesIncludeTax"), type: "switch" },
                { name: "payments.allowAdvance", label: t("settings.allowAdvance"), type: "switch" },
                { name: "warranty.defaultDays", label: t("settings.warrantyDays"), type: "number", required: true },
                { name: "warranty.terms", label: t("settings.warrantyTerms"), type: "textarea", wide: true },
                { name: "invoiceTerms", label: t("settings.invoiceTerms"), type: "textarea", wide: true },
              ]} />
          </CardContent></Card>
        </TabsContent>
        <TabsContent value="numbering" className="mt-4">
          <Card><CardHeader><div><CardTitle>{t("settings.tabs.numbering")}</CardTitle><CardDescription>{t("settings.numberingHint")}</CardDescription></div></CardHeader><CardContent>
            <SchemaForm schema={S.settingsUpdateSchema} submitLabel={t("common.saveChanges")} columns={2}
              initial={Object.fromEntries(Object.entries(s?.numbering ?? { booking: "BK", service: "VAR", dealer: "DLR", submission: "DL", invoice: "INV", payment: "PAY", estimate: "EST" }).map(([k, v]) => [`numbering.${k}`, v]))}
              onSubmit={save}
              fields={["booking", "service", "dealer", "submission", "invoice", "payment", "estimate"].map((k) => ({ name: `numbering.${k}`, label: t(`settings.prefix.${k}` as TranslationKey), type: "text" as const, required: true }))} />
          </CardContent></Card>
        </TabsContent>
        <TabsContent value="preferences" className="mt-4">
          <Card><CardContent className="flex flex-wrap items-center gap-6">
            <span className="flex items-center gap-2 text-sm">{t("shell.language")} <LanguageSwitcher /></span>
            <span className="flex items-center gap-2 text-sm">{t("shell.theme")} <ThemeSwitcher /></span>
          </CardContent></Card>
        </TabsContent>
      </Tabs>
    </PortalPage>
  );
}
