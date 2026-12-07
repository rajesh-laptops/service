"use client";

import { ENQUIRY_TRANSITIONS } from "@lsc/business-rules";
import { PRODUCT_APPROVAL_STATUSES, PRODUCT_CATEGORIES, PRODUCT_CATEGORY_SLUGS, PRODUCT_ENQUIRY_STATUSES, type ProductEnquiryStatus } from "@lsc/constants";
import type { DealerProfile, ProductEnquiryDoc, ProductHistoryEntry } from "@lsc/shared-types";
import { orderBy, where } from "firebase/firestore";
import {
  ArchiveIcon,
  ArrowLeftIcon,
  BanIcon,
  CheckCircle2Icon,
  CopyIcon,
  EditIcon,
  ExternalLinkIcon,
  EyeIcon,
  InboxIcon,
  LaptopIcon,
  LayoutGridIcon,
  ListIcon,
  MessageCircleIcon,
  MoreHorizontalIcon,
  PhoneIcon,
  PlusIcon,
  SearchIcon,
  SendIcon,
  StoreIcon,
  TagIcon,
  TrendingUpIcon,
  WrenchIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { PortalPage } from "@/components/app/page";
import { StatCard } from "@/components/dashboard/stat-card";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input, Textarea, inputClassName } from "@/components/ui/input";
import { waHref, telHref } from "@/config/business";
import { useAuth } from "@/features/auth/auth-provider";
import { useCommand } from "@/hooks/use-command";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime, formatPhone, toBusinessDateKey } from "@/lib/utils/format";
import { ProductForm } from "./product-form";
import { ApprovalStatusBadge, AvailabilityBadge, EnquiryStatusBadge, HistoryList, PriceBlock, PublishedBadge, StorageImage, newProductId, salesLabel, specRows, type ProductRow } from "./shared";

type EnquiryRow = ProductEnquiryDoc & { id: string };

function useDid() {
  const { profile } = useAuth();
  return profile?.dealerId ?? null;
}

export function useDealerProducts(did: string | null) {
  return useLiveCollection<ProductRow>(did ? "dealerProducts" : null, [where("dealerId", "==", did ?? "-"), orderBy("updatedAt", "desc")], [did]);
}

export function useDealerEnquiries(did: string | null) {
  return useLiveCollection<EnquiryRow>(did ? "productEnquiries" : null, [where("dealerId", "==", did ?? "-"), orderBy("createdAt", "desc")], [did]);
}

const ms = (v: { toMillis?: () => number } | null | undefined) => v?.toMillis?.() ?? 0;

/* ------------------------------ listing actions ----------------------------- */

type Confirm = null | "sold" | "archive" | "submit";

/** Every action a dealer (or admin) can take on a listing; the server re-validates each one. */
export function ProductActions({ product: p, portal, variant = "menu" }: { product: ProductRow; portal: "dealer" | "admin"; variant?: "menu" | "buttons" }) {
  const { t } = useI18n();
  const router = useRouter();
  const [confirm, setConfirm] = useState<Confirm>(null);
  const availability = useCommand("setDealerProductAvailability", { success: t("sales.actions.updated") });
  const archive = useCommand("archiveDealerProduct", { success: t("sales.actions.updated") });
  const submit = useCommand("submitDealerProduct", { success: t("sales.form.submitted") });
  const duplicate = useCommand<{ productId: string; copiedImages: number; totalImages: number }>("duplicateDealerProduct", { success: (d) => t("sales.actions.duplicated", { copied: d.copiedImages, total: d.totalImages }) });

  const base = portal === "dealer" ? "/dealer/laptops" : "/admin/laptops";
  const archived = p.approvalStatus === "ARCHIVED";
  const sold = p.availability === "sold";
  const canEdit = portal === "dealer" && !archived && !sold;
  const canSubmit = portal === "dealer" && !sold && ["DRAFT", "CHANGES_REQUESTED", "REJECTED"].includes(p.approvalStatus);
  const canAvail = !archived && !sold;

  const items: { key: string; label: string; icon: ReactNode; onSelect: () => void; danger?: boolean; show: boolean }[] = [
    { key: "view", label: t("sales.actions.view"), icon: <EyeIcon />, onSelect: () => router.push(`${base}/${p.id}`), show: variant === "menu" },
    { key: "edit", label: t("sales.actions.edit"), icon: <EditIcon />, onSelect: () => router.push(`/dealer/laptops/${p.id}/edit`), show: canEdit },
    { key: "submit", label: t("sales.actions.submit"), icon: <SendIcon />, onSelect: () => setConfirm("submit"), show: canSubmit },
    { key: "duplicate", label: t("sales.actions.duplicate"), icon: <CopyIcon />, onSelect: async () => {
      const res = await duplicate.run({ productId: p.id, newProductId: newProductId() });
      if (res.ok) router.push(`/dealer/laptops/${res.data.productId}/edit`);
    }, show: portal === "dealer" },
    { key: "unavailable", label: t("sales.actions.markUnavailable"), icon: <BanIcon />, onSelect: () => void availability.run({ productId: p.id, availability: "unavailable" }), show: canAvail && p.availability === "available" },
    { key: "available", label: t("sales.actions.markAvailable"), icon: <CheckCircle2Icon />, onSelect: () => void availability.run({ productId: p.id, availability: "available" }), show: canAvail && p.availability === "unavailable" },
    { key: "sold", label: t("sales.actions.markSold"), icon: <TagIcon />, onSelect: () => setConfirm("sold"), show: canAvail },
    { key: "archive", label: t("sales.actions.archive"), icon: <ArchiveIcon />, onSelect: () => setConfirm("archive"), danger: true, show: !archived },
  ];
  const visible = items.filter((i) => i.show);

  const dialogs = (
    <>
      <ConfirmDialog open={confirm === "sold"} onOpenChange={(o) => !o && setConfirm(null)} title={t("sales.actions.confirmSoldTitle")} description={t("sales.actions.confirmSoldBody")} confirmLabel={t("sales.actions.markSold")} cancelLabel={t("common.cancel")} onConfirm={() => void availability.run({ productId: p.id, availability: "sold" })} />
      <ConfirmDialog open={confirm === "archive"} onOpenChange={(o) => !o && setConfirm(null)} title={t("sales.actions.confirmArchiveTitle")} description={t("sales.actions.confirmArchiveBody")} confirmLabel={t("sales.actions.archive")} cancelLabel={t("common.cancel")} destructive onConfirm={() => void archive.run({ productId: p.id, reason: null })} />
      <ConfirmDialog open={confirm === "submit"} onOpenChange={(o) => !o && setConfirm(null)} title={t("sales.actions.confirmSubmitTitle")} description={t("sales.actions.confirmSubmitBody")} confirmLabel={t("sales.actions.submit")} cancelLabel={t("common.cancel")} onConfirm={() => void submit.run({ productId: p.id })} />
    </>
  );

  if (variant === "buttons") {
    return (
      <div className="flex flex-wrap gap-2">
        {visible.map((i) => (
          <Button key={i.key} size="sm" variant={i.key === "submit" ? "accent" : i.key === "edit" ? "default" : "outline"} className={i.danger ? "text-destructive hover:text-destructive" : undefined} onClick={i.onSelect}>
            {i.icon} {i.label}
          </Button>
        ))}
        {dialogs}
      </div>
    );
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" variant="ghost" aria-label={t("sales.actions.more")} title={t("sales.actions.more")}>
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {visible.map((i, idx) => (
            <div key={i.key}>
              {i.danger && idx > 0 ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem onSelect={i.onSelect} className={i.danger ? "text-destructive focus:text-destructive" : undefined}>
                {i.icon} {i.label}
              </DropdownMenuItem>
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {dialogs}
    </>
  );
}

/* --------------------------------- listings --------------------------------- */

type SortKey = "updated" | "newest" | "priceAsc" | "priceDesc" | "views";
const PAGE = 12;

/** Search, status/category filter, sort and pagination over a live product list (shared by dealer and admin). */
export function useProductFilters(rows: ProductRow[] | undefined, initialStatus = "") {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState<SortKey>(initialStatus === "PENDING_APPROVAL" ? "newest" : "updated");
  useEffect(() => {
    const h = setTimeout(() => setDebounced(q.trim().toLowerCase()), 200);
    return () => clearTimeout(h);
  }, [q]);
  // Page resets to 1 whenever the filter combination changes (no effect needed).
  const filterKey = JSON.stringify([debounced, status, category, sort]);
  const [paging, setPaging] = useState({ key: filterKey, page: 1 });
  const page = paging.key === filterKey ? paging.page : 1;
  const setPage = (p: number) => setPaging({ key: filterKey, page: p });

  const filtered = useMemo(() => {
    let list = (rows ?? []).filter((p) => {
      if (status && p.approvalStatus !== status && !(status === "SOLD" && p.availability === "sold")) return false;
      if (category && p.category !== category) return false;
      if (debounced) {
        const hay = `${p.title} ${p.brand} ${p.model} ${p.dealerName} ${p.id} ${p.slug} ${p.category} ${p.condition}`.toLowerCase();
        if (!debounced.split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      return true;
    });
    const by: Record<SortKey, (a: ProductRow, b: ProductRow) => number> = {
      updated: (a, b) => ms(b.updatedAt) - ms(a.updatedAt),
      newest: (a, b) => (initialStatus === "PENDING_APPROVAL" ? ms(a.submittedAt) - ms(b.submittedAt) : ms(b.createdAt) - ms(a.createdAt)),
      priceAsc: (a, b) => a.pricePaise - b.pricePaise,
      priceDesc: (a, b) => b.pricePaise - a.pricePaise,
      views: (a, b) => (b.viewCount ?? 0) - (a.viewCount ?? 0),
    };
    list = [...list].sort(by[sort]);
    return list;
  }, [rows, status, category, debounced, sort, initialStatus]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pageCount);
  return { q, setQ, status, setStatus, category, setCategory, sort, setSort, page: current, setPage, pageCount, total: filtered.length, items: filtered.slice((current - 1) * PAGE, current * PAGE) };
}

export function ProductToolbar({ f, extra }: { f: ReturnType<typeof useProductFilters>; extra?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      <div className="relative min-w-0 flex-1 sm:min-w-64">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input type="search" value={f.q} onChange={(e) => f.setQ(e.target.value)} placeholder={t("sales.list.search")} aria-label={t("sales.list.search")} className="pl-9" />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <select aria-label={t("sales.detail.status")} className={cn(inputClassName, "sm:w-44")} value={f.status} onChange={(e) => f.setStatus(e.target.value)}>
          <option value="">{t("sales.list.allStatuses")}</option>
          {PRODUCT_APPROVAL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`sales.approval.${s}` as TranslationKey)}
            </option>
          ))}
          <option value="SOLD">{t("sales.availability.sold")}</option>
        </select>
        <select aria-label={t("sales.form.category")} className={cn(inputClassName, "sm:w-44")} value={f.category} onChange={(e) => f.setCategory(e.target.value)}>
          <option value="">{t("sales.list.allCategories")}</option>
          {PRODUCT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {salesLabel.category(t, c)}
            </option>
          ))}
        </select>
        <select aria-label={t("sales.list.sortLabel")} className={cn(inputClassName, "col-span-2 sm:w-44")} value={f.sort} onChange={(e) => f.setSort(e.target.value as SortKey)}>
          {(["updated", "newest", "priceAsc", "priceDesc", "views"] as const).map((s) => (
            <option key={s} value={s}>
              {t(`sales.list.sort.${s}` as TranslationKey)}
            </option>
          ))}
        </select>
      </div>
      {extra}
    </div>
  );
}

export function Pager({ page, pageCount, total, onPage }: { page: number; pageCount: number; total: number; onPage: (p: number) => void }) {
  const { t } = useI18n();
  if (total <= PAGE) return null;
  const from = (page - 1) * PAGE + 1;
  const to = Math.min(total, page * PAGE);
  return (
    <nav className="flex items-center justify-between gap-3 pt-2" aria-label="Pagination">
      <p className="text-sm text-muted-foreground">{t("sales.list.showing", { from, to, total })}</p>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          {t("sales.public.prev")}
        </Button>
        <Button size="sm" variant="outline" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
          {t("sales.public.next")}
        </Button>
      </div>
    </nav>
  );
}

function ProductCardDealer({ p, portal }: { p: ProductRow; portal: "dealer" | "admin" }) {
  const { t, locale } = useI18n();
  const href = `${portal === "dealer" ? "/dealer" : "/admin"}/laptops/${p.id}`;
  return (
    <Card className="group flex flex-col overflow-hidden transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-card-hover motion-reduce:transform-none motion-reduce:transition-none">
      <Link href={href} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <StorageImage path={p.primaryImage} alt={p.title} className="aspect-[4/3] w-full" />
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex flex-wrap gap-1.5">
          <ApprovalStatusBadge status={p.approvalStatus} />
          {p.availability !== "available" ? <AvailabilityBadge availability={p.availability} /> : null}
        </div>
        <Link href={href} className="line-clamp-2 font-medium leading-snug text-foreground hover:text-primary">
          {p.title}
        </Link>
        <p className="text-xs text-muted-foreground">
          {salesLabel.category(t, p.category)} · {salesLabel.condition(t, p.condition)}
          {portal === "admin" ? ` · ${p.dealerName}` : ""}
        </p>
        <PriceBlock pricePaise={p.pricePaise} originalPricePaise={p.originalPricePaise} discountPercent={p.discountPercent} />
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-2 text-xs text-muted-foreground">
          <span>
            {t("sales.list.views", { count: p.viewCount ?? 0 })} · {t("sales.list.enquiries", { count: p.enquiryCount ?? 0 })}
          </span>
          <ProductActions product={p} portal={portal} />
        </div>
        <p className="text-[11px] text-muted-foreground">{p.updatedAt ? t("sales.list.updated", { date: formatDate(p.updatedAt.toDate(), locale) }) : null}</p>
      </div>
    </Card>
  );
}

export function ProductTable({ items, portal }: { items: ProductRow[]; portal: "dealer" | "admin" }) {
  const { t, locale } = useI18n();
  const base = portal === "dealer" ? "/dealer/laptops" : "/admin/laptops";
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full min-w-[900px] text-sm">
        <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2.5 font-medium">{t("sales.enquiries.laptop")}</th>
            {portal === "admin" ? <th className="px-3 py-2.5 font-medium">{t("sales.detail.dealer")}</th> : null}
            <th className="px-3 py-2.5 font-medium">{t("sales.form.category")}</th>
            <th className="px-3 py-2.5 text-right font-medium">{t("sales.form.price")}</th>
            <th className="px-3 py-2.5 font-medium">{t("sales.detail.status")}</th>
            <th className="px-3 py-2.5 font-medium">{t("sales.form.availability")}</th>
            <th className="px-3 py-2.5 text-right font-medium">{t("sales.detail.views")}</th>
            <th className="px-3 py-2.5 text-right font-medium">{t("sales.detail.enquiries")}</th>
            <th className="px-3 py-2.5 font-medium">{t("sales.list.created")}</th>
            <th className="px-3 py-2.5" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((p) => (
            <tr key={p.id} className="transition-colors hover:bg-muted/40">
              <td className="px-3 py-2">
                <Link href={`${base}/${p.id}`} className="flex items-center gap-3">
                  <StorageImage path={p.primaryImage} alt="" className="size-12 shrink-0 rounded-md" />
                  <span className="min-w-0">
                    <span className="line-clamp-1 font-medium text-foreground hover:text-primary">{p.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {salesLabel.brand(t, p.brand)} {p.model}
                    </span>
                  </span>
                </Link>
              </td>
              {portal === "admin" ? <td className="px-3 py-2">{p.dealerName}</td> : null}
              <td className="px-3 py-2">
                {salesLabel.category(t, p.category)}
                <span className="block text-xs text-muted-foreground">{salesLabel.condition(t, p.condition)}</span>
              </td>
              <td className="px-3 py-2 text-right">
                <PriceBlock pricePaise={p.pricePaise} originalPricePaise={null} discountPercent={null} />
              </td>
              <td className="px-3 py-2">
                <div className="flex flex-col items-start gap-1">
                  <ApprovalStatusBadge status={p.approvalStatus} />
                  <PublishedBadge published={p.publicationStatus === "published"} />
                </div>
              </td>
              <td className="px-3 py-2">
                <AvailabilityBadge availability={p.availability} />
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{p.viewCount ?? 0}</td>
              <td className="px-3 py-2 text-right tabular-nums">{p.enquiryCount ?? 0}</td>
              <td className="px-3 py-2 text-xs text-muted-foreground">
                {p.createdAt ? formatDate(p.createdAt.toDate(), locale) : ""}
                <span className="block">{p.updatedAt ? t("sales.list.updated", { date: formatDate(p.updatedAt.toDate(), locale) }) : null}</span>
              </td>
              <td className="px-3 py-2 text-right">
                <ProductActions product={p} portal={portal} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const viewListeners = new Set<() => void>();
/** Grid/list preference persisted per browser (falls back to grid when storage is unavailable). */
function useStoredView(key: string): ["grid" | "rows", (v: "grid" | "rows") => void] {
  const view = useSyncExternalStore(
    (cb) => {
      viewListeners.add(cb);
      return () => viewListeners.delete(cb);
    },
    () => {
      try {
        return localStorage.getItem(key) === "rows" ? "rows" : "grid";
      } catch {
        return "grid";
      }
    },
    () => "grid" as const,
  );
  const set = (v: "grid" | "rows") => {
    try {
      localStorage.setItem(key, v);
    } catch {
      // storage unavailable: preference is not remembered
    }
    viewListeners.forEach((l) => l());
  };
  return [view, set];
}

export function ProductCollection({ state, portal, initialStatus, emptyAction }: { state: ReturnType<typeof useDealerProducts>; portal: "dealer" | "admin"; initialStatus?: string; emptyAction?: ReactNode }) {
  const { t } = useI18n();
  const f = useProductFilters(state.data, initialStatus);
  const [view, choose] = useStoredView(`lsc.${portal}.laptops.view`);

  if (state.status === "loading") return <LoadingSkeleton variant="cards" rows={6} />;
  if (state.status === "error") return <ErrorState title={t("sales.list.loadError")} onRetry={() => location.reload()} />;
  if (!state.data.length && !initialStatus) {
    return <EmptyState icon={LaptopIcon} title={t("sales.list.empty")} description={portal === "dealer" ? t("sales.list.emptyHint") : undefined} action={emptyAction} />;
  }

  return (
    <div className="space-y-4">
      <ProductToolbar
        f={f}
        extra={
          <div className="flex rounded-lg border border-border bg-card p-0.5" role="group" aria-label={t("sales.list.sortLabel")}>
            <Button size="icon-sm" variant={view === "grid" ? "soft" : "ghost"} aria-pressed={view === "grid"} aria-label={t("sales.list.grid")} title={t("sales.list.grid")} onClick={() => choose("grid")}>
              <LayoutGridIcon />
            </Button>
            <Button size="icon-sm" variant={view === "rows" ? "soft" : "ghost"} aria-pressed={view === "rows"} aria-label={t("sales.list.rows")} title={t("sales.list.rows")} onClick={() => choose("rows")}>
              <ListIcon />
            </Button>
          </div>
        }
      />
      {f.total === 0 ? (
        <EmptyState size="compact" icon={SearchIcon} title={initialStatus === "PENDING_APPROVAL" ? t("sales.admin.queueEmpty") : t("sales.list.noMatch")} />
      ) : view === "grid" ? (
        <div key={`${f.page}-${f.sort}`} className="grid animate-in fade-in-0 gap-4 duration-300 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 motion-reduce:animate-none">
          {f.items.map((p) => (
            <ProductCardDealer key={p.id} p={p} portal={portal} />
          ))}
        </div>
      ) : (
        <ProductTable items={f.items} portal={portal} />
      )}
      <Pager page={f.page} pageCount={f.pageCount} total={f.total} onPage={f.setPage} />
    </div>
  );
}

export function DealerLaptops() {
  const { t } = useI18n();
  const did = useDid();
  const state = useDealerProducts(did);
  const add = (
    <Button asChild>
      <Link href="/dealer/laptops/new">
        <PlusIcon /> {t("nav.items.addLaptop")}
      </Link>
    </Button>
  );
  return (
    <PortalPage title={t("sales.list.title")} description={t("sales.list.description")} actions={add}>
      <ProductCollection state={state} portal="dealer" emptyAction={add} />
    </PortalPage>
  );
}

export function DealerLaptopEditor({ productId }: { productId?: string }) {
  const { t } = useI18n();
  return (
    <PortalPage title={productId ? t("sales.form.editTitle") : t("sales.form.newTitle")} description={productId ? undefined : t("sales.form.newDescription")}>
      <div className="mx-auto w-full max-w-5xl">
        <ProductForm productId={productId} />
      </div>
    </PortalPage>
  );
}

/* --------------------------------- details ---------------------------------- */

export function ProductSummary({ p, portal }: { p: ProductRow; portal: "dealer" | "admin" }) {
  const { t, locale } = useI18n();
  const [active, setActive] = useState(0);
  const images = p.images ?? [];
  const rows = specRows(p.specifications, t);
  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
      <Card className="overflow-hidden">
        <StorageImage key={images[active] ?? "none"} path={images[active] ?? null} alt={p.title} className="aspect-[4/3] w-full animate-in fade-in-0 duration-300 motion-reduce:animate-none" />
        {images.length > 1 ? (
          <div className="flex gap-2 overflow-x-auto p-3">
            {images.map((path, i) => (
              <button key={path} type="button" onClick={() => setActive(i)} aria-label={t("sales.images.photo", { index: i + 1 })} aria-current={i === active} className={cn("shrink-0 overflow-hidden rounded-md border-2 transition-colors", i === active ? "border-primary" : "border-transparent hover:border-border")}>
                <StorageImage path={path} alt="" className="size-16" />
              </button>
            ))}
          </div>
        ) : null}
      </Card>
      <div className="space-y-4">
        <Card>
          <CardContent className="space-y-3 pt-6">
            <div className="flex flex-wrap gap-1.5">
              <ApprovalStatusBadge status={p.approvalStatus} />
              <PublishedBadge published={p.publicationStatus === "published"} />
              <AvailabilityBadge availability={p.availability} />
            </div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {salesLabel.category(t, p.category)} · {salesLabel.condition(t, p.condition)}
            </p>
            <h2 className="text-xl font-semibold leading-snug">{p.title}</h2>
            <p className="text-sm text-muted-foreground">
              {salesLabel.brand(t, p.brand)} {p.model}
              {portal === "admin" ? ` · ${p.dealerName}` : ""}
            </p>
            <PriceBlock pricePaise={p.pricePaise} originalPricePaise={p.originalPricePaise} discountPercent={p.discountPercent} negotiable={p.priceNegotiable} size="lg" />
            {p.offerDescription ? <p className="text-sm font-medium text-primary">{p.offerDescription}</p> : null}
            {p.reapproval && p.approvalStatus === "PENDING_APPROVAL" ? <p className="text-sm text-warning">{t("sales.detail.reapprovalPending")}</p> : null}
            {p.reviewNote ? (
              <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
                <span className="font-medium">{t("sales.form.reviewNote")}:</span> {p.reviewNote}
              </p>
            ) : null}
            <p className={cn("flex items-center gap-1.5 text-sm", p.isPublic ? "text-success" : "text-muted-foreground")}>
              <span className={cn("size-2 rounded-full", p.isPublic ? "bg-success" : "bg-muted-foreground")} aria-hidden />
              {p.isPublic ? t("sales.detail.publicNow") : t("sales.detail.notPublic")}
              {p.approvalStatus === "APPROVED" && p.publicationStatus === "published" ? (
                <Link href={`/laptops/${p.slug}`} target="_blank" className="ml-auto inline-flex items-center gap-1 text-primary hover:underline">
                  {t("sales.detail.publicLink")} <ExternalLinkIcon className="size-3.5" aria-hidden />
                </Link>
              ) : null}
            </p>
            <dl className="grid grid-cols-2 gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
              <div>
                <dt>{t("sales.list.created")}</dt>
                <dd className="text-foreground">{p.createdAt ? formatDateTime(p.createdAt.toDate(), locale) : "—"}</dd>
              </div>
              <div>
                <dt>{t("sales.detail.submittedAt")}</dt>
                <dd className="text-foreground">{p.submittedAt ? formatDateTime(p.submittedAt.toDate(), locale) : "—"}</dd>
              </div>
              <div>
                <dt>{t("sales.detail.approvedAt")}</dt>
                <dd className="text-foreground">{p.approvedAt ? formatDateTime(p.approvedAt.toDate(), locale) : "—"}</dd>
              </div>
              <div>
                <dt>{t("sales.form.quantity")}</dt>
                <dd className="text-foreground">{p.quantity}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="text-base">{t("sales.public.about")}</CardTitle>
          <CardDescription>{p.shortDescription}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          <p className="whitespace-pre-line text-sm leading-relaxed">{p.description}</p>
          <div className="space-y-3">
            {rows.length ? (
              <dl className="divide-y divide-border rounded-lg border border-border text-sm">
                {rows.map((r) => (
                  <div key={r.label} className="flex justify-between gap-3 px-3 py-2">
                    <dt className="text-muted-foreground">{r.label}</dt>
                    <dd className="text-right font-medium">{r.value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">{t("sales.detail.notSpecified")}</p>
            )}
            <p className="text-sm">
              <span className="text-muted-foreground">{t("sales.detail.warranty")}: </span>
              {p.warranty?.available && p.warranty.durationMonths ? `${t("sales.detail.months", { count: p.warranty.durationMonths })}${p.warranty.description ? ` · ${p.warranty.description}` : ""}` : t("sales.detail.noWarranty")}
            </p>
            {p.returnPolicy ? (
              <p className="text-sm">
                <span className="text-muted-foreground">{t("sales.form.returnPolicy")}: </span>
                {p.returnPolicy}
              </p>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function ProductPerformance({ p }: { p: ProductRow }) {
  const { t } = useI18n();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("sales.detail.performance")}</CardTitle>
        <CardDescription>{t("sales.detail.metricsNote")}</CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [t("sales.detail.views"), p.viewCount],
          [t("sales.detail.whatsappClicks"), p.whatsappClickCount],
          [t("sales.detail.callClicks"), p.callClickCount],
          [t("sales.detail.enquiries"), p.enquiryCount],
        ].map(([label, value]) => (
          <div key={label as string} className="rounded-lg border border-border p-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{(value as number) ?? 0}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function ProductHistoryCard({ productId }: { productId: string }) {
  const { t } = useI18n();
  const history = useLiveCollection<ProductHistoryEntry>(`dealerProducts/${productId}/history`, [orderBy("at", "desc")], [productId], 100);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("sales.detail.history")}</CardTitle>
      </CardHeader>
      <CardContent>{history.status === "loading" ? <LoadingSkeleton rows={3} /> : <HistoryList entries={history.data} emptyLabel={t("sales.detail.noHistory")} />}</CardContent>
    </Card>
  );
}

export function DealerLaptopDetail({ productId }: { productId: string }) {
  const { t } = useI18n();
  const state = useLiveDoc<ProductRow>(`dealerProducts/${productId}`, [productId]);
  const back = (
    <Button asChild variant="ghost" size="sm">
      <Link href="/dealer/laptops">
        <ArrowLeftIcon /> {t("sales.detail.back")}
      </Link>
    </Button>
  );
  if (state.status === "loading") return <LoadingSkeleton variant="page" />;
  if (state.status === "error" || !state.data) return <PortalPage title={t("sales.detail.notFound")} actions={back}><ErrorState title={t("sales.detail.notFound")} /></PortalPage>;
  const p = state.data;
  return (
    <PortalPage title={p.title} actions={back}>
      <ProductActions product={p} portal="dealer" variant="buttons" />
      <ProductSummary p={p} portal="dealer" />
      <div className="grid gap-5 lg:grid-cols-2">
        <ProductPerformance p={p} />
        <ProductHistoryCard productId={p.id} />
      </div>
    </PortalPage>
  );
}

/* -------------------------------- categories -------------------------------- */

export function DealerLaptopCategories() {
  const { t } = useI18n();
  const did = useDid();
  const state = useDealerProducts(did);
  return (
    <PortalPage title={t("sales.categoriesPage.title")} description={t("sales.categoriesPage.description")}>
      {state.status === "loading" ? (
        <LoadingSkeleton variant="cards" rows={3} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          {PRODUCT_CATEGORIES.map((c) => {
            const list = (state.data ?? []).filter((p) => p.category === c && p.approvalStatus !== "ARCHIVED");
            return (
              <Card key={c} className="transition-shadow hover:shadow-card-hover">
                <CardHeader>
                  <CardTitle className="text-base">{salesLabel.category(t, c)}</CardTitle>
                  <CardDescription>{t("sales.categoriesPage.count", { count: list.length })}</CardDescription>
                </CardHeader>
                <CardContent className="flex items-center justify-between gap-2">
                  <span className="text-sm text-success">{t("sales.categoriesPage.live", { count: list.filter((p) => p.isPublic).length })}</span>
                  <Button asChild size="sm" variant="link">
                    <Link href={`/laptops/${PRODUCT_CATEGORY_SLUGS[c]}`} target="_blank">
                      {t("sales.detail.publicLink")}
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </PortalPage>
  );
}

/* --------------------------------- enquiries -------------------------------- */

export function EnquiryList({ state, portal }: { state: ReturnType<typeof useDealerEnquiries>; portal: "dealer" | "admin" }) {
  const { t, locale } = useI18n();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (state.data ?? []).filter((e) => (!status || e.status === status) && (!s || `${e.customerName} ${e.customerPhone} ${e.productTitle}`.toLowerCase().includes(s)));
  }, [state.data, q, status]);
  const filterKey = `${q}|${status}`;
  const [paging, setPaging] = useState({ key: filterKey, page: 1 });
  const page = paging.key === filterKey ? paging.page : 1;
  const setPage = (p: number) => setPaging({ key: filterKey, page: p });
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE));
  const items = filtered.slice((Math.min(page, pageCount) - 1) * PAGE, Math.min(page, pageCount) * PAGE);
  const base = portal === "dealer" ? "/dealer/enquiries" : "/admin/laptop-enquiries";

  if (state.status === "loading") return <LoadingSkeleton variant="table" rows={6} />;
  if (state.status === "error") return <ErrorState onRetry={() => location.reload()} />;
  if (!state.data.length) return <EmptyState icon={InboxIcon} title={t("sales.enquiries.empty")} description={t("sales.enquiries.emptyHint")} />;
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("sales.enquiries.search")} aria-label={t("sales.enquiries.search")} className="pl-9" />
        </div>
        <select aria-label={t("sales.enquiries.status")} className={cn(inputClassName, "sm:w-52")} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{t("sales.list.allStatuses")}</option>
          {PRODUCT_ENQUIRY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`sales.enquiryStatus.${s}` as TranslationKey)}
            </option>
          ))}
        </select>
      </div>
      {!filtered.length ? (
        <EmptyState size="compact" icon={SearchIcon} title={t("sales.list.noMatch")} />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {items.map((e) => (
            <li key={e.id}>
              <Link href={`${base}/${e.id}`} className="flex flex-col gap-1.5 px-4 py-3 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-medium">
                    {e.customerName}
                    {e.status === "NEW" ? <span className="size-2 rounded-full bg-primary" aria-hidden /> : null}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {e.productTitle} · {e.message}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {e.followUpAt ? <span>{t("sales.enquiries.followUp")}: {formatDate(e.followUpAt.toDate(), locale)}</span> : null}
                  <span>{e.createdAt ? formatDateTime(e.createdAt.toDate(), locale) : ""}</span>
                  <EnquiryStatusBadge status={e.status} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager page={Math.min(page, pageCount)} pageCount={pageCount} total={filtered.length} onPage={setPage} />
    </div>
  );
}

export function DealerEnquiries() {
  const { t } = useI18n();
  const did = useDid();
  const state = useDealerEnquiries(did);
  return (
    <PortalPage title={t("sales.enquiries.title")} description={t("sales.enquiries.description")}>
      <EnquiryList state={state} portal="dealer" />
    </PortalPage>
  );
}

export function EnquiryUpdateForm({ enquiry: e }: { enquiry: EnquiryRow }) {
  const { t } = useI18n();
  const [status, setStatus] = useState<"" | ProductEnquiryStatus>("");
  const [note, setNote] = useState("");
  const [follow, setFollow] = useState(e.followUpAt ? toBusinessDateKey(e.followUpAt.toDate()) : "");
  const [error, setError] = useState<string | null>(null);
  const update = useCommand("updateProductEnquiry", { success: t("sales.enquiries.updated") });
  const initialFollow = e.followUpAt ? toBusinessDateKey(e.followUpAt.toDate()) : "";
  const followChanged = follow !== initialFollow;

  const onSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!status && !note.trim() && !followChanged) {
      setError(t("validation.nothingToUpdate"));
      return;
    }
    setError(null);
    const res = await update.run({ enquiryId: e.id, status: status || undefined, note: note.trim() || null, followUpDate: followChanged ? follow || null : undefined });
    if (res.ok) {
      setStatus("");
      setNote("");
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <label htmlFor="enq-status" className="text-sm font-medium">
          {t("sales.enquiries.newStatus")}
        </label>
        <select id="enq-status" className={inputClassName} value={status} onChange={(ev) => setStatus(ev.target.value as ProductEnquiryStatus | "")}>
          <option value="">{t("sales.enquiries.keepStatus")}</option>
          {ENQUIRY_TRANSITIONS[e.status].map((s) => (
            <option key={s} value={s}>
              {t(`sales.enquiryStatus.${s}` as TranslationKey)}
            </option>
          ))}
        </select>
        {status === "CONVERTED" ? <p className="text-xs text-muted-foreground">{t("sales.enquiries.convertedHint")}</p> : null}
      </div>
      <div className="space-y-1.5">
        <label htmlFor="enq-note" className="text-sm font-medium">
          {t("sales.enquiries.note")}
        </label>
        <Textarea id="enq-note" rows={3} maxLength={1000} value={note} onChange={(ev) => setNote(ev.target.value)} />
        <p className="text-xs text-muted-foreground">{t("sales.enquiries.noteHint")}</p>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="enq-follow" className="text-sm font-medium">
          {t("sales.enquiries.followUp")}
        </label>
        <Input id="enq-follow" type="date" value={follow} onChange={(ev) => setFollow(ev.target.value)} />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={update.pending}>
        {t("sales.enquiries.update")}
      </Button>
    </form>
  );
}

export function EnquiryDetail({ enquiryId, portal }: { enquiryId: string; portal: "dealer" | "admin" }) {
  const { t, locale } = useI18n();
  const state = useLiveDoc<EnquiryRow>(`productEnquiries/${enquiryId}`, [enquiryId]);
  const history = useLiveCollection<ProductHistoryEntry>(`productEnquiries/${enquiryId}/history`, [orderBy("at", "desc")], [enquiryId], 100);
  const back = (
    <Button asChild variant="ghost" size="sm">
      <Link href={portal === "dealer" ? "/dealer/enquiries" : "/admin/laptop-enquiries"}>
        <ArrowLeftIcon /> {t("sales.enquiries.back")}
      </Link>
    </Button>
  );
  if (state.status === "loading") return <LoadingSkeleton variant="page" />;
  if (state.status === "error" || !state.data) return <PortalPage title={t("sales.enquiries.notFound")} actions={back}><ErrorState title={t("sales.enquiries.notFound")} /></PortalPage>;
  const e = state.data;
  const greeting = t("sales.enquiries.replyTemplate", { name: e.customerName, title: e.productTitle });
  return (
    <PortalPage title={e.customerName} description={e.productTitle} actions={back}>
      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-5">
          <Card>
            <CardContent className="space-y-4 pt-6">
              <div className="flex flex-wrap items-center gap-2">
                <EnquiryStatusBadge status={e.status} />
                <span className="text-xs text-muted-foreground">
                  {t("sales.enquiries.received")}: {e.createdAt ? formatDateTime(e.createdAt.toDate(), locale) : ""}
                </span>
              </div>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">{t("sales.enquiries.phone")}</dt>
                  <dd className="font-medium tabular-nums">{formatPhone(e.customerPhone)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{t("sales.enquiries.preferred")}</dt>
                  <dd className="font-medium">{t(`sales.contactMethod.${e.preferredContactMethod}` as TranslationKey)}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-muted-foreground">{t("sales.enquiries.laptop")}</dt>
                  <dd>
                    <Link href={`${portal === "dealer" ? "/dealer" : "/admin"}/laptops/${e.productId}`} className="font-medium text-primary hover:underline">
                      {e.productTitle}
                    </Link>
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-muted-foreground">{t("sales.enquiries.message")}</dt>
                  <dd className="whitespace-pre-line rounded-lg bg-muted/50 px-3 py-2">{e.message}</dd>
                </div>
                {e.lastNote ? (
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground">{t("sales.enquiries.lastNote")}</dt>
                    <dd>{e.lastNote}</dd>
                  </div>
                ) : null}
              </dl>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <a href={telHref(e.customerPhone)}>
                    <PhoneIcon /> {t("sales.enquiries.call")}
                  </a>
                </Button>
                <Button asChild>
                  <a href={waHref(e.customerPhone, greeting)} target="_blank" rel="noreferrer">
                    <MessageCircleIcon /> {t("sales.enquiries.whatsapp")}
                  </a>
                </Button>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("sales.enquiries.history")}</CardTitle>
            </CardHeader>
            <CardContent>{history.status === "loading" ? <LoadingSkeleton rows={3} /> : <HistoryList entries={history.data} emptyLabel={t("sales.detail.noHistory")} />}</CardContent>
          </Card>
        </div>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">{t("sales.enquiries.update")}</CardTitle>
          </CardHeader>
          <CardContent>
            <EnquiryUpdateForm key={`${e.status}-${e.followUpAt?.toMillis?.() ?? 0}`} enquiry={e} />
          </CardContent>
        </Card>
      </div>
    </PortalPage>
  );
}

/* --------------------------------- overview --------------------------------- */

/** Laptop-sales section of the dealer dashboard. Every number comes from the dealer's own live records. */
export function DealerSalesOverview() {
  const { t, locale } = useI18n();
  const did = useDid();
  const products = useDealerProducts(did);
  const enquiries = useDealerEnquiries(did);
  const dealer = useLiveDoc<DealerProfile>(did ? `dealerProfiles/${did}` : null, [did]);
  const list = products.data ?? [];
  const enq = enquiries.data ?? [];
  const count = (fn: (p: ProductRow) => boolean) => list.filter(fn).length;
  const eCount = (s: ProductEnquiryStatus) => enq.filter((e) => e.status === s).length;
  const top = [...list].filter((p) => (p.viewCount ?? 0) > 0).sort((a, b) => (b.viewCount ?? 0) - (a.viewCount ?? 0)).slice(0, 5);
  const maxViews = Math.max(1, ...top.map((p) => p.viewCount ?? 0));
  const loading = products.status === "loading" || enquiries.status === "loading";

  return (
    <section className="space-y-4" aria-labelledby="sales-overview-title">
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-gradient-to-br from-primary-soft/60 to-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{formatDate(new Date(), locale)}</p>
          <h2 id="sales-overview-title" className="text-lg font-semibold">
            {t("sales.overview.welcome", { name: dealer.data?.businessName ?? "" })}
          </h2>
          <p className="text-sm text-muted-foreground">{t("sales.overview.title")}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Button asChild>
            <Link href="/dealer/laptops/new">
              <PlusIcon /> {t("nav.items.addLaptop")}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/dealer/laptops">
              <LaptopIcon /> {t("sales.overview.viewListings")}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/dealer/enquiries">
              <InboxIcon /> {t("sales.overview.viewNewEnquiries")}
              {eCount("NEW") ? <span className="ml-1 rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">{eCount("NEW")}</span> : null}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/dealer/submissions">
              <WrenchIcon /> {t("sales.overview.viewRepairs")}
            </Link>
          </Button>
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton variant="cards" rows={4} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <StatCard label={t("sales.overview.active")} value={count((p) => p.isPublic)} icon={StoreIcon} tone="green" />
            <StatCard label={t("sales.overview.pending")} value={count((p) => p.approvalStatus === "PENDING_APPROVAL")} icon={SendIcon} tone="amber" />
            <StatCard label={t("sales.overview.approved")} value={count((p) => p.approvalStatus === "APPROVED")} icon={CheckCircle2Icon} tone="blue" />
            <StatCard label={t("sales.overview.rejected")} value={count((p) => p.approvalStatus === "REJECTED" || p.approvalStatus === "CHANGES_REQUESTED")} icon={BanIcon} tone="blue" />
            <StatCard label={t("sales.overview.sold")} value={count((p) => p.availability === "sold")} icon={TagIcon} tone="navy" />
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label={t("sales.overview.enquiries")} value={enq.length} icon={InboxIcon} tone="blue" />
            <StatCard label={t("sales.overview.newEnquiries")} value={eCount("NEW")} icon={MessageCircleIcon} tone="blue" />
            <StatCard label={t("sales.overview.contacted")} value={eCount("CONTACTED") + eCount("INTERESTED")} icon={PhoneIcon} tone="amber" />
            <StatCard label={t("sales.overview.converted")} value={eCount("CONVERTED")} icon={TrendingUpIcon} tone="green" hint={t("sales.overview.convertedNote")} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("sales.overview.performance")}</CardTitle>
                <CardDescription>{t("sales.detail.metricsNote")}</CardDescription>
              </CardHeader>
              <CardContent>
                {top.length ? (
                  <ul className="space-y-3">
                    {top.map((p) => (
                      <li key={p.id}>
                        <div className="flex justify-between gap-2 text-sm">
                          <Link href={`/dealer/laptops/${p.id}`} className="truncate hover:text-primary">
                            {p.title}
                          </Link>
                          <span className="tabular-nums text-muted-foreground">{p.viewCount}</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div className="animate-bar-grow h-full origin-left rounded-full bg-primary" style={{ width: `${((p.viewCount ?? 0) / maxViews) * 100}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">{t("sales.overview.noViews")}</p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base">{t("sales.overview.recentEnquiries")}</CardTitle>
                <Button asChild size="sm" variant="link">
                  <Link href="/dealer/enquiries">{t("common.viewAll")}</Link>
                </Button>
              </CardHeader>
              <CardContent>
                {enq.length ? (
                  <ul className="divide-y divide-border">
                    {enq.slice(0, 5).map((e) => (
                      <li key={e.id}>
                        <Link href={`/dealer/enquiries/${e.id}`} className="flex items-center justify-between gap-2 py-2 text-sm hover:text-primary">
                          <span className="min-w-0 truncate">
                            {e.customerName} · <span className="text-muted-foreground">{e.productTitle}</span>
                          </span>
                          <EnquiryStatusBadge status={e.status} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">{t("sales.overview.noEnquiries")}</p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base">{t("sales.overview.recentLaptops")}</CardTitle>
                <Button asChild size="sm" variant="link">
                  <Link href="/dealer/laptops">{t("common.viewAll")}</Link>
                </Button>
              </CardHeader>
              <CardContent>
                {list.length ? (
                  <ul className="divide-y divide-border">
                    {[...list].sort((a, b) => ms(b.createdAt) - ms(a.createdAt)).slice(0, 5).map((p) => (
                      <li key={p.id}>
                        <Link href={`/dealer/laptops/${p.id}`} className="flex items-center gap-3 py-2 text-sm hover:text-primary">
                          <StorageImage path={p.primaryImage} alt="" className="size-10 shrink-0 rounded-md" />
                          <span className="min-w-0 flex-1 truncate">{p.title}</span>
                          <ApprovalStatusBadge status={p.approvalStatus} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">{t("sales.list.empty")}</p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </section>
  );
}

