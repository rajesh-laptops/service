"use client";

import { LAPTOP_BRANDS, REFURBISHED_GRADES, REFURBISHED_STATUSES } from "@lsc/constants";
import type { RefurbishedListingDoc } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy } from "firebase/firestore";
import { LaptopIcon } from "lucide-react";
import { useState } from "react";
import { ActionDialog } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import type { FieldDef } from "@/components/app/schema-form";
import { Badge } from "@/components/ui/badge";
import { useReady } from "@/features/admin/operations";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";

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
    { name: "warrantyMonths", label: t("refurbished.warrantyMonths"), type: "number", required: true, min: "0", max: "36" },
    { name: "conditionNotes", label: t("refurbished.conditionNotes"), type: "textarea", wide: true },
    { name: "images", label: t("refurbished.photos"), type: "files", folder, accept: "image", maxFiles: 8, wide: true },
  ];
}

function NewListingDialog() {
  const { t } = useI18n();
  const [key] = useState(() => (globalThis.crypto?.randomUUID?.() ?? String(Date.now())).replace(/-/g, ""));
  const fields = useListingFields(`refurbished/${key}`);
  return (
    <ActionDialog command="upsertRefurbishedListing" wide title={t("refurbished.add")} triggerLabel={t("refurbished.add")} triggerSize="default" triggerTestId="add-refurbished" schema={S.refurbishedListingSchema} success={t("common.saved")}
      initial={{ grade: "A", status: "available", warrantyMonths: 3 }} fields={fields} />
  );
}

function EditListingDialog({ l }: { l: RefurbishedListingDoc }) {
  const { t } = useI18n();
  const fields = useListingFields(`refurbished/${l.id}`);
  return (
    <ActionDialog command="upsertRefurbishedListing" wide title={t("common.edit")} triggerLabel={t("common.edit")} triggerVariant="ghost" schema={S.refurbishedListingSchema} success={t("common.saved")} extra={{ listingId: l.id }}
      initial={{ title: l.title, brand: l.brand, model: l.model, processor: l.processor ?? "", ramGb: l.ramGb ?? "", storage: l.storage ?? "", display: l.display ?? "", grade: l.grade, status: l.status, pricePaise: (l.pricePaise / 100).toFixed(2), warrantyMonths: l.warrantyMonths, conditionNotes: l.conditionNotes ?? "", images: l.images }}
      fields={fields} />
  );
}

export function AdminRefurbished() {
  const { t } = useI18n();
  const { ready, has } = useReady();
  const state = useLiveCollection<RefurbishedListingDoc>(ready && has("inventory.view") ? "refurbishedListings" : null, [orderBy("updatedAt", "desc")], [ready]);
  const canManage = has("inventory.manage");
  return (
    <PortalPage title={t("nav.items.refurbished")} description={t("refurbished.description")} actions={canManage ? <NewListingDialog /> : null}>
      <LiveTable
        testId="refurbished-table"
        state={state}
        csvName="refurbished"
        searchText={(l) => `${l.title} ${l.brand} ${l.model}`}
        empty={{ icon: LaptopIcon, title: t("refurbished.empty") }}
        columns={[
          { id: "title", header: t("refurbished.title"), cell: (l) => <div><p className="font-medium">{l.title}</p><p className="text-xs text-muted-foreground">{l.brand} {l.model}</p></div>, value: (l) => l.title, sortable: true },
          { id: "specs", header: t("refurbished.specs"), cell: (l) => [l.processor, l.ramGb ? `${l.ramGb} GB RAM` : null, l.storage].filter(Boolean).join(" · ") || "—" },
          { id: "grade", header: t("refurbished.grade"), cell: (l) => t(`refurbished.grades.${l.grade}` as TranslationKey), value: (l) => l.grade },
          { id: "price", header: t("refurbished.price"), cell: (l) => <Money paise={l.pricePaise} />, value: (l) => l.pricePaise / 100, sortable: true },
          { id: "warranty", header: t("refurbished.warrantyMonths"), cell: (l) => l.warrantyMonths, value: (l) => l.warrantyMonths },
          { id: "status", header: t("common.status"), cell: (l) => <Badge tone={l.status === "available" ? "success" : l.status === "reserved" ? "warning" : "neutral"}>{t(`refurbished.statuses.${l.status}` as TranslationKey)}</Badge>, value: (l) => l.status },
          { id: "actions", header: t("common.actions"), cell: (l) => (canManage ? <EditListingDialog l={l} /> : null) },
        ]}
      />
    </PortalPage>
  );
}
