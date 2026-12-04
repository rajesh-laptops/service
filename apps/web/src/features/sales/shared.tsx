"use client";

import type { ProductApprovalStatus, ProductAvailability, ProductEnquiryStatus } from "@lsc/constants";
import type { DealerProductDoc, ProductHistoryEntry, ProductSpecifications } from "@lsc/shared-types";
import { getDownloadURL, ref } from "firebase/storage";
import { ImageOffIcon, LaptopIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { StatusBadge } from "@/components/feedback/status-badge";
import type { BadgeTone } from "@/components/ui/badge";
import { getFirebaseStorage } from "@/lib/firebase/client";
import { useI18n } from "@/lib/i18n/provider";
import type { TFunction, TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDateTime } from "@/lib/utils/format";

/* ---------------------------------- badges ---------------------------------- */

const APPROVAL_TONE: Record<ProductApprovalStatus, BadgeTone> = {
  DRAFT: "neutral",
  PENDING_APPROVAL: "warning",
  CHANGES_REQUESTED: "accent",
  APPROVED: "success",
  REJECTED: "danger",
  ARCHIVED: "outline",
};
const AVAILABILITY_TONE: Record<ProductAvailability, BadgeTone> = { available: "success", sold: "info", unavailable: "warning" };
const ENQUIRY_TONE: Record<ProductEnquiryStatus, BadgeTone> = {
  NEW: "accent",
  CONTACTED: "info",
  INTERESTED: "warning",
  CONVERTED: "success",
  NOT_INTERESTED: "neutral",
  CLOSED: "outline",
};

export function ApprovalStatusBadge({ status }: { status: ProductApprovalStatus }) {
  const { t } = useI18n();
  return <StatusBadge tone={APPROVAL_TONE[status]} label={t(`sales.approval.${status}` as TranslationKey)} />;
}

export function AvailabilityBadge({ availability }: { availability: ProductAvailability }) {
  const { t } = useI18n();
  return <StatusBadge tone={AVAILABILITY_TONE[availability]} label={t(`sales.availability.${availability}` as TranslationKey)} />;
}

export function PublishedBadge({ published }: { published: boolean }) {
  const { t } = useI18n();
  return <StatusBadge tone={published ? "info" : "outline"} dot={published} label={t(published ? "sales.publication.published" : "sales.publication.unpublished")} />;
}

export function EnquiryStatusBadge({ status }: { status: ProductEnquiryStatus }) {
  const { t } = useI18n();
  return <StatusBadge tone={ENQUIRY_TONE[status]} label={t(`sales.enquiryStatus.${status}` as TranslationKey)} />;
}

/* ---------------------------------- labels ---------------------------------- */

export const salesLabel = {
  category: (t: TFunction, v: string) => t(`sales.category.${v}` as TranslationKey),
  brand: (t: TFunction, v: string) => t(`sales.brand.${v}` as TranslationKey),
  condition: (t: TFunction, v: string) => t(`sales.condition.${v}` as TranslationKey),
  storageType: (t: TFunction, v: string) => t(`sales.storageType.${v}` as TranslationKey),
};

/** Compact "i5 11th Gen · 16 GB · 512 GB SSD" line; omits what the dealer left blank. */
export function specSummary(s: ProductSpecifications, t: TFunction): string {
  const cpu = [s.processorBrand, s.processorModel, s.processorGeneration].filter(Boolean).join(" ");
  const ram = s.ramGb ? `${s.ramGb} GB RAM` : null;
  const storage = s.storageGb ? `${s.storageGb >= 1024 && s.storageGb % 1024 === 0 ? `${s.storageGb / 1024} TB` : `${s.storageGb} GB`}${s.storageType ? ` ${salesLabel.storageType(t, s.storageType)}` : ""}` : null;
  return [cpu || null, ram, storage].filter(Boolean).join(" · ");
}

/** Every specification the dealer filled in, as label/value rows (blank ones are omitted, never guessed). */
export function specRows(s: ProductSpecifications, t: TFunction): { label: string; value: string }[] {
  const rows: [TranslationKey, string | number | null][] = [
    ["sales.form.processorBrand", s.processorBrand],
    ["sales.form.processorModel", s.processorModel],
    ["sales.form.processorGeneration", s.processorGeneration],
    ["sales.form.ramGb", s.ramGb ? `${s.ramGb} GB` : null],
    ["sales.form.ramType", s.ramType],
    ["sales.form.storageType", s.storageType ? salesLabel.storageType(t, s.storageType) : null],
    ["sales.form.storageGb", s.storageGb ? `${s.storageGb} GB` : null],
    ["sales.form.graphics", s.graphics],
    ["sales.form.graphicsMemoryGb", s.graphicsMemoryGb ? `${s.graphicsMemoryGb} GB` : null],
    ["sales.form.displaySizeInches", s.displaySizeInches ? `${s.displaySizeInches}"` : null],
    ["sales.form.displayResolution", s.displayResolution],
    ["sales.form.operatingSystem", s.operatingSystem],
    ["sales.form.batteryCondition", s.batteryCondition],
    ["sales.form.keyboardLayout", s.keyboardLayout],
    ["sales.form.colour", s.colour],
    ["sales.form.weightKg", s.weightKg ? `${s.weightKg} kg` : null],
  ];
  return rows.filter(([, v]) => v !== null && v !== "").map(([k, v]) => ({ label: t(k), value: String(v) }));
}

/** Selling price, with the original price and discount only when genuine. */
export function PriceBlock({ pricePaise, originalPricePaise, discountPercent, negotiable, size = "md" }: { pricePaise: number; originalPricePaise: number | null; discountPercent: number | null; negotiable?: boolean; size?: "md" | "lg" }) {
  const { t, locale } = useI18n();
  const whole = (p: number) => formatCurrency(p, locale).replace(/\.00$/, "");
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <span className={cn("font-semibold tabular-nums text-foreground", size === "lg" ? "text-3xl" : "text-lg")}>{whole(pricePaise)}</span>
      {originalPricePaise && discountPercent ? (
        <>
          <span className="text-sm text-muted-foreground line-through tabular-nums" aria-label={`${t("sales.public.originalPrice")} ${whole(originalPricePaise)}`}>
            {whole(originalPricePaise)}
          </span>
          <span className="rounded-md bg-success/10 px-1.5 py-0.5 text-xs font-semibold text-success">{t("sales.public.off", { percent: discountPercent })}</span>
        </>
      ) : null}
      {negotiable ? <span className="text-xs font-medium text-muted-foreground">· {t("sales.public.negotiable")}</span> : null}
    </div>
  );
}

/* --------------------------------- images ----------------------------------- */

const urlCache = new Map<string, string>();

/** Resolve a private Storage path (dealer/admin portals) to a download URL, respecting storage.rules. */
export function useStorageUrl(path: string | null | undefined): { url: string | null; failed: boolean } {
  const [resolved, setResolved] = useState<{ path: string; url: string | null; failed: boolean } | null>(null);
  useEffect(() => {
    if (!path || urlCache.has(path)) return;
    let alive = true;
    getDownloadURL(ref(getFirebaseStorage(), path))
      .then((u) => {
        urlCache.set(path, u);
        if (alive) setResolved({ path, url: u, failed: false });
      })
      .catch(() => {
        if (alive) setResolved({ path, url: null, failed: true });
      });
    return () => {
      alive = false;
    };
  }, [path]);
  if (!path) return { url: null, failed: false };
  const cached = urlCache.get(path);
  if (cached) return { url: cached, failed: false };
  return resolved?.path === path ? { url: resolved.url, failed: resolved.failed } : { url: null, failed: false };
}

export function StorageImage({ path, alt, className, fallbackClassName }: { path: string | null | undefined; alt: string; className?: string; fallbackClassName?: string }) {
  const { url, failed } = useStorageUrl(path);
  const [loaded, setLoaded] = useState(false);
  if (!path || failed) {
    return (
      <div className={cn("flex items-center justify-center bg-muted text-muted-foreground", className, fallbackClassName)} role="img" aria-label={alt}>
        {failed ? <ImageOffIcon className="size-6" aria-hidden /> : <LaptopIcon className="size-8" aria-hidden />}
      </div>
    );
  }
  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      {!loaded ? <div className="absolute inset-0 animate-pulse bg-muted" aria-hidden /> : null}
      {url ? (
        // Private, token-scoped download URLs cannot go through the Next image optimiser.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={alt} loading="lazy" decoding="async" onLoad={() => setLoaded(true)} className={cn("size-full object-cover transition-opacity duration-300 motion-reduce:transition-none", loaded ? "opacity-100" : "opacity-0")} />
      ) : null}
    </div>
  );
}

/* --------------------------------- history ---------------------------------- */

export function HistoryList({ entries, emptyLabel }: { entries: (ProductHistoryEntry & { id: string })[] | undefined; emptyLabel: string }) {
  const { t, locale } = useI18n();
  if (!entries?.length) return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
  return (
    <ol className="relative space-y-4 border-l border-border pl-5">
      {entries.map((h) => (
        <li key={h.id} className="relative">
          <span className="absolute -left-[25px] top-1.5 size-2.5 rounded-full border-2 border-background bg-primary" aria-hidden />
          <p className="text-sm font-medium text-foreground">{t(`sales.history.${h.action}` as TranslationKey)}</p>
          <p className="text-xs text-muted-foreground">
            {h.actor?.name} · {h.at ? formatDateTime(h.at.toDate(), locale) : "…"}
          </p>
          {h.note ? <p className="mt-1 whitespace-pre-line rounded-md bg-muted/60 px-2.5 py-1.5 text-sm text-foreground">{h.note}</p> : null}
        </li>
      ))}
    </ol>
  );
}

/** Client-side id in Firestore auto-id style (20 chars, [A-Za-z0-9]). */
export function newProductId(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export type ProductRow = DealerProductDoc & { id: string };
