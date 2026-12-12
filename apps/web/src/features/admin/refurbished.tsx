"use client";

import { LAPTOP_BRANDS, REFURBISHED_GRADES, REFURBISHED_STATUSES } from "@lsc/constants";
import type { RefurbishedListingDoc } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy } from "firebase/firestore";
import { ExternalLinkIcon, EyeIcon, EyeOffIcon, LaptopIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import type { FieldDef } from "@/components/app/schema-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { refurbishedImageUrl } from "@/features/public/business";
import { FIREBASE_WEB_DEFAULTS } from "@/config/firebase-web";
import { clientEnv } from "@/lib/env/client-env";
import { useReady } from "@/features/admin/operations";
import { RefurbishedSalesHistory, SellLaptopModal, type SellableListing } from "@/features/invoices/invoices";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";

function newFolderKey() {
  return (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`).replace(/-/g, "");
}

function useListingFields(folder: string): FieldDef[] {
  const { t } = useI18n();
  return [
    { name: "title", label: t("refurbished.title"), type: "text", required: true, wide: true },
    { name: "brand", label: t("fields.brand"), type: "select", required: true, options: LAPTOP_BRANDS.map((b) => ({ value: b, label: b })) },
    { name: "model", label: t("fields.model"), type: "text", required: true },
    { name: "processor", label: t("refurbished.processor"), type: "text" },
    { name: "ramGb", label: t("refurbished.ram"), type: "number", min: "1", max: "256" },
    { name: "storage", label: t("refurbished.storage"), type: "text" },
    { name: "display", label: t("refurbished.display"), type: "text" },
    { name: "grade", label: t("refurbished.grade"), type: "select", required: true, options: REFURBISHED_GRADES.map((g) => ({ value: g, label: t(`refurbished.grades.${g}` as TranslationKey) })) },
    { name: "status", label: t("common.status"), type: "select", required: true, options: REFURBISHED_STATUSES.map((s) => ({ value: s, label: t(`refurbished.statuses.${s}` as TranslationKey) })) },
    { name: "pricePaise", label: t("refurbished.price"), type: "money", required: true },
    { name: "discountPaise", label: t("refurbished.discount"), type: "money", description: "Optional. Customers see the price minus this discount." },
    { name: "warrantyMonths", label: t("refurbished.warrantyMonths"), type: "number", required: true, min: "0", max: "36" },
    { name: "conditionNotes", label: t("refurbished.conditionNotes"), type: "textarea", wide: true },
    { name: "images", label: t("refurbished.photos"), type: "files", folder, accept: "image", maxFiles: 8, wide: true, description: "Up to 8 photos (JPG, PNG, WebP or HEIC, max 10 MB each). The first photo is the cover on the website." },
  ];
}

function NewListingDialog() {
  const { t } = useI18n();
  const [key, setKey] = useState(newFolderKey);
  const fields = useListingFields(`refurbished/${key}`);
  return (
    <ActionDialog command="upsertRefurbishedListing" wide title={t("refurbished.add")} triggerLabel={t("refurbished.add")} triggerSize="default" triggerTestId="add-refurbished" schema={S.refurbishedListingSchema} success={t("common.saved")}
      initial={{ grade: "A", status: "available", warrantyMonths: 3 }} onDone={() => setKey(newFolderKey())} fields={fields} />
  );
}

function EditListingDialog({ l }: { l: RefurbishedListingDoc }) {
  const { t } = useI18n();
  const fields = useListingFields(`refurbished/${l.id}`);
  return (
    <ActionDialog command="upsertRefurbishedListing" wide title={t("common.edit")} triggerLabel={t("common.edit")} triggerVariant="ghost" schema={S.refurbishedListingSchema} success={t("common.saved")} extra={{ listingId: l.id }}
      initial={{ title: l.title, brand: l.brand, model: l.model, processor: l.processor ?? "", ramGb: l.ramGb ?? "", storage: l.storage ?? "", display: l.display ?? "", grade: l.grade, status: l.status, pricePaise: (l.pricePaise / 100).toFixed(2), discountPaise: l.discountPaise ? (l.discountPaise / 100).toFixed(2) : "", warrantyMonths: l.warrantyMonths, conditionNotes: l.conditionNotes ?? "", images: l.images }}
      fields={fields} />
  );
}

function AdminThumb({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <div className="flex size-12 items-center justify-center rounded-md bg-muted text-[10px] text-muted-foreground">No photo</div>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- Firebase Storage URL
    <img src={src} alt="" className="size-12 rounded-md border border-border object-cover" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} data-testid="refurb-thumb" />
  );
}

const bucket = clientEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || FIREBASE_WEB_DEFAULTS.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;

export function AdminRefurbished() {
  const { t } = useI18n();
  const { ready, has } = useReady();
  const canManage = has("inventory.manage");
  const canSell = has("sales.create");
  const canSeeSales = has("sales.view") || canSell;
  const canViewStock = has("inventory.view") || canSeeSales;
  const live = useLiveCollection<RefurbishedListingDoc>(ready && canViewStock ? "refurbishedListings" : null, [orderBy("updatedAt", "desc")], [ready]);
  // Deleted listings are kept for sales history but not shown here.
  const state = live.data ? { ...live, data: live.data.filter((l) => !l.deleted) } : live;
  const [salesKey, setSalesKey] = useState(0);
  const [selling, setSelling] = useState<SellableListing | null>(null);
  const table = (
      <LiveTable
        testId="refurbished-table"
        state={state}
        csvName="refurbished"
        searchText={(l) => `${l.title} ${l.brand} ${l.model}`}
        empty={{ icon: LaptopIcon, title: t("refurbished.empty") }}
        columns={[
          {
            id: "photo",
            header: "",
            cell: (l) => {
              const src = refurbishedImageUrl(bucket, l.images[0]);
              return <AdminThumb key={src ?? "none"} src={src} />;
            },
          },
          { id: "title", header: t("refurbished.title"), cell: (l) => <div><p className="font-medium">{l.title}</p><p className="text-xs text-muted-foreground">{l.brand} {l.model} · {l.images.length} photo{l.images.length === 1 ? "" : "s"}</p></div>, value: (l) => l.title, sortable: true },
          { id: "specs", header: t("refurbished.specs"), cell: (l) => [l.processor, l.ramGb ? `${l.ramGb} GB RAM` : null, l.storage].filter(Boolean).join(" · ") || "—" },
          { id: "grade", header: t("refurbished.grade"), cell: (l) => t(`refurbished.grades.${l.grade}` as TranslationKey), value: (l) => l.grade },
          { id: "price", header: t("refurbished.price"), cell: (l) => <div><Money paise={l.pricePaise - (l.discountPaise ?? 0)} />{l.discountPaise ? <p className="text-xs text-muted-foreground line-through"><Money paise={l.pricePaise} /></p> : null}</div>, value: (l) => (l.pricePaise - (l.discountPaise ?? 0)) / 100, sortable: true },
          { id: "warranty", header: t("refurbished.warrantyMonths"), cell: (l) => l.warrantyMonths, value: (l) => l.warrantyMonths },
          { id: "status", header: t("common.status"), cell: (l) => <Badge tone={l.status === "available" ? "success" : l.status === "reserved" ? "warning" : "neutral"}>{t(`refurbished.statuses.${l.status}` as TranslationKey)}</Badge>, value: (l) => l.status },
          {
            id: "actions",
            header: t("common.actions"),
            cell: (l) =>
              canManage || canSell ? (
                <div className="flex items-center gap-1">
                  {canSell && (l.status === "available" || l.status === "reserved") ? (
                    <Button size="sm" onClick={() => setSelling(l)} data-testid={`refurb-sell-${l.id}`}>Sell</Button>
                  ) : null}
                  {l.status === "available" ? (
                    <Button asChild size="sm" variant="ghost"><a href={`/refurbished/${l.id}`} target="_blank" rel="noreferrer" aria-label="View on website"><ExternalLinkIcon /></a></Button>
                  ) : null}
                  {canManage && (l.status === "available" || l.status === "hidden") ? (
                    <CommandButton command="setRefurbishedPublished" input={{ listingId: l.id, published: l.status !== "available" }} label={l.status === "available" ? <><EyeOffIcon /> Hide</> : <><EyeIcon /> Publish</>} variant="ghost" success={l.status === "available" ? "Hidden from the website" : "Published on the website"} testId={`refurb-publish-${l.id}`} />
                  ) : null}
                  {canManage ? <EditListingDialog l={l} /> : null}
                  {canManage ? <CommandButton command="deleteRefurbishedListing" input={{ listingId: l.id }} label={<Trash2Icon />} variant="ghost" confirm={`Remove “${l.title}”? It is taken off the website and this list. Past sales keep their record.`} success={t("common.deleted")} testId={`refurb-delete-${l.id}`} /> : null}
                </div>
              ) : null,
          },
        ]}
      />
  );
  return (
    <PortalPage title={t("nav.items.refurbished")} description={t("refurbished.description")} actions={canManage ? <NewListingDialog /> : null}>
      {canSeeSales ? (
        <Tabs defaultValue="stock">
          <TabsList><TabsTrigger value="stock">Stock</TabsTrigger><TabsTrigger value="sales" data-testid="refurb-sales-tab">Sales history</TabsTrigger></TabsList>
          <TabsContent value="stock" className="mt-4">{table}</TabsContent>
          <TabsContent value="sales" className="mt-4"><RefurbishedSalesHistory reloadKey={salesKey} /></TabsContent>
        </Tabs>
      ) : table}
      <SellLaptopModal listing={selling} onClose={() => setSelling(null)} onSold={() => setSalesKey((k) => k + 1)} />
    </PortalPage>
  );
}
