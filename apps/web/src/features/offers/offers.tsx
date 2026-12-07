"use client";

import {
  DEFAULT_OFFER_TEMPLATE,
  formatRupees,
  normalizeWaPhone,
  offerStatus,
  offerVariables,
  renderOfferMessage,
  type OfferLike,
  type OfferStatus,
} from "@lsc/business-rules";
import type { CustomerProfile as CustomerProfileDoc } from "@lsc/shared-types";
import { orderBy } from "firebase/firestore";
import { CalendarIcon, CopyIcon, ImageIcon, Loader2Icon, MonitorIcon, PencilIcon, PlusIcon, PowerIcon, Share2Icon, SmartphoneIcon, TagIcon, Trash2Icon, XIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { PortalPage } from "@/components/app/page";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { BUSINESS_DEFAULTS } from "@/config/business";
import { SERVICES_CATALOG } from "@/config/services-catalog";
import { ChatPreview, shopVariables, useBusinessSettings, WhatsAppGlyph } from "@/features/repairs/whatsapp";
import { runCommand } from "@/lib/api/client";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { uploadFiles } from "@/lib/data/uploads";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { toBusinessDateKey } from "@/lib/utils/format";

export type Offer = OfferLike & { id: string; createdAt: number | null; updatedAt: number | null };

const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random().toString(36).slice(2)}`).replace(/-/g, "");
const STATUS_TONE: Record<OfferStatus, string> = {
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  scheduled: "bg-sky-50 text-sky-700 ring-sky-200",
  expired: "bg-slate-100 text-slate-600 ring-slate-200",
  inactive: "bg-amber-50 text-amber-700 ring-amber-200",
};
const SERVICE_OPTIONS = Array.from(new Set(SERVICES_CATALOG.map((s) => s.shortTitle || s.title))).slice(0, 40);

/** The offer message for WhatsApp, from the owner's saved "offer" template (or the default). */
export function useOfferMessage() {
  const settings = useBusinessSettings();
  return useCallback(
    (o: OfferLike) => {
      const tpl = settings.data?.whatsappTemplates?.offer?.trim() || DEFAULT_OFFER_TEMPLATE;
      return renderOfferMessage(tpl, offerVariables(o, { ...shopVariables(settings.data), mapLink: settings.data?.profile?.mapUrl || BUSINESS_DEFAULTS.mapUrl }));
    },
    [settings.data],
  );
}

/** Admin → Offers & Promotions. */
export function OffersPage() {
  const { t } = useI18n();
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<OfferStatus | "all">("all");
  const [editing, setEditing] = useState<Offer | "new" | null>(null);
  const [sharing, setSharing] = useState<Offer | null>(null);
  const today = toBusinessDateKey(new Date());

  const load = useCallback(async () => {
    const res = await runCommand<{ offers: Offer[] }>("listOffers");
    if (res.ok) {
      setOffers(res.data.offers);
      setError(null);
    } else setError(res.error.message);
  }, []);
  useEffect(() => {
    // Initial load runs after paint (setTimeout) so no state is set synchronously inside the effect.
    const first = setTimeout(() => void load(), 0);
    // Stay current when the owner comes back to this tab (e.g. after editing on another device).
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(first);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<OfferStatus, number> = { active: 0, scheduled: 0, expired: 0, inactive: 0 };
    for (const o of offers ?? []) c[offerStatus(o, today)]++;
    return c;
  }, [offers, today]);
  const shown = (offers ?? []).filter((o) => filter === "all" || offerStatus(o, today) === filter);

  return (
    <PortalPage
      title={t("offers.title")}
      description={t("offers.description")}
      actions={
        <Button size="lg" className="press-effect" onClick={() => setEditing("new")} data-testid="offer-new">
          <PlusIcon /> {t("offers.create")}
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" data-testid="offer-stats">
        {(["active", "scheduled", "expired"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setFilter(filter === k ? "all" : k)} aria-pressed={filter === k} className={cn("press-effect rounded-2xl p-3 text-left ring-1 transition-all hover:-translate-y-0.5", STATUS_TONE[k], filter === k && "ring-2")}>
            <p className="text-xs font-medium opacity-80">{t(`offers.status.${k}`)}</p>
            <p className="mt-0.5 text-2xl font-bold tabular-nums">{offers ? counts[k] : "–"}</p>
          </button>
        ))}
        <button type="button" onClick={() => setFilter("all")} aria-pressed={filter === "all"} className={cn("press-effect rounded-2xl bg-primary-soft/60 p-3 text-left text-primary ring-1 ring-primary/20 transition-all hover:-translate-y-0.5", filter === "all" && "ring-2")}>
          <p className="text-xs font-medium opacity-80">{t("offers.total")}</p>
          <p className="mt-0.5 text-2xl font-bold tabular-nums">{offers ? offers.length : "–"}</p>
        </button>
      </div>

      {error ? (
        <div className="rounded-xl bg-destructive-soft p-4 text-sm text-destructive-soft-foreground">
          {error} <Button variant="link" onClick={() => void load()}>{t("common.retry")}</Button>
        </div>
      ) : !offers ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 3 }, (_, i) => <div key={i} className="skeleton-shimmer h-72 rounded-2xl bg-muted" />)}</div>
      ) : !shown.length ? (
        <EmptyState icon={TagIcon} title={offers.length ? t("offers.noneInFilter") : t("offers.empty")} description={offers.length ? undefined : t("offers.emptyHint")} />
      ) : (
        <>
          <p className="text-sm font-semibold text-muted-foreground">{filter === "all" ? t("offers.recent") : t(`offers.status.${filter}`)}</p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="offer-list">
            {shown.map((o) => (
              <OfferCard key={o.id} offer={o} status={offerStatus(o, today)} onEdit={() => setEditing(o)} onShare={() => setSharing(o)} onChanged={() => void load()} />
            ))}
          </div>
        </>
      )}
      {editing ? <OfferEditor offer={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} /> : null}
      {sharing ? <OfferShareDialog offer={sharing} onClose={() => setSharing(null)} /> : null}
    </PortalPage>
  );
}

/** Attractive offer card (also used as the live preview in the editor). */
export function OfferCard({ offer, status, onEdit, onShare, onChanged, preview }: { offer: OfferLike & { id?: string }; status: OfferStatus; onEdit?: () => void; onShare?: () => void; onChanged?: () => void; preview?: boolean }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState<"toggle" | "delete" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const badge = offer.discountType === "percent" && offer.discountPercent ? `${offer.discountPercent}% OFF` : offer.discountType === "fixed" && offer.discountAmountPaise ? `${formatRupees(offer.discountAmountPaise)} OFF` : null;
  const fmt = (k: string) => new Date(`${k}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

  const toggle = async () => {
    if (!offer.id) return;
    setBusy("toggle");
    const res = await runCommand("setOfferActive", { offerId: offer.id, active: !offer.active });
    setBusy(null);
    if (!res.ok) return toast.error(res.error.message);
    toast.success(offer.active ? t("offers.deactivated") : t("offers.activated"));
    onChanged?.();
  };
  const remove = async () => {
    if (!offer.id) return;
    setBusy("delete");
    const res = await runCommand("deleteOffer", { offerId: offer.id });
    setBusy(null);
    setConfirmDelete(false);
    if (!res.ok) return toast.error(res.error.message);
    toast.success(t("offers.deleted"));
    onChanged?.();
  };

  return (
    <article className="animate-card-enter flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-shadow hover:shadow-md" data-testid="offer-card">
      <div className="relative aspect-[16/8] bg-[radial-gradient(120%_140%_at_0%_0%,#0b2e83_0%,#1d4ed8_55%,#f47721_130%)]">
        {offer.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- uploaded offer banner
          <img src={offer.imageUrl} alt="" className="absolute inset-0 size-full object-cover" loading="lazy" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-xl font-bold text-white/95">{offer.title || t("offers.titlePlaceholder")}</div>
        )}
        {badge ? <span className="absolute top-3 left-3 rounded-full bg-[#f47721] px-3 py-1 text-sm font-extrabold text-white shadow">{badge}</span> : null}
        <span className={cn("absolute top-3 right-3 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1", STATUS_TONE[status])}>{t(`offers.status.${status}`)}</span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="text-lg leading-snug font-bold">{offer.title || t("offers.titlePlaceholder")}</h3>
        {offer.offerPricePaise ? (
          <p className="flex items-baseline gap-2">
            <span className="text-xl font-bold text-primary">{formatRupees(offer.offerPricePaise)}</span>
            {offer.originalPricePaise ? <span className="text-sm text-muted-foreground line-through">{formatRupees(offer.originalPricePaise)}</span> : null}
          </p>
        ) : null}
        {offer.description ? <p className="line-clamp-3 text-sm text-muted-foreground">{offer.description}</p> : null}
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><CalendarIcon className="size-3.5" /> {fmt(offer.startsOn)} – {fmt(offer.endsOn)}</p>
        {offer.appliesTo?.length ? (
          <div className="flex flex-wrap gap-1">{offer.appliesTo.slice(0, 4).map((s) => <span key={s} className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{s}</span>)}{offer.appliesTo.length > 4 ? <span className="text-[11px] text-muted-foreground">+{offer.appliesTo.length - 4}</span> : null}</div>
        ) : null}
        {preview ? null : (
          <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2">
            <Button size="sm" className="press-effect bg-[#25D366] text-white hover:bg-[#1ebe5b]" onClick={onShare} data-testid="offer-share">
              <WhatsAppGlyph className="size-4" /> {t("offers.shareWhatsApp")}
            </Button>
            <Button size="sm" variant="ghost" onClick={onEdit} data-testid="offer-edit"><PencilIcon /> {t("offers.edit")}</Button>
            <Button size="sm" variant="ghost" onClick={() => void toggle()} disabled={!!busy} data-testid="offer-toggle">
              {busy === "toggle" ? <Loader2Icon className="animate-spin" /> : <PowerIcon />} {offer.active ? t("offers.deactivate") : t("offers.activate")}
            </Button>
            {confirmDelete ? (
              <span className="flex items-center gap-1">
                <Button size="sm" variant="destructive" onClick={() => void remove()} disabled={!!busy} data-testid="offer-delete-confirm">{busy === "delete" ? <Loader2Icon className="animate-spin" /> : null} {t("offers.confirmDelete")}</Button>
                <Button size="icon-sm" variant="ghost" onClick={() => setConfirmDelete(false)} aria-label={t("common.cancel")}><XIcon /></Button>
              </span>
            ) : (
              <Button size="icon-sm" variant="ghost" onClick={() => setConfirmDelete(true)} aria-label={t("offers.delete")} data-testid="offer-delete"><Trash2Icon /></Button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

type Draft = {
  title: string;
  description: string;
  discountType: "percent" | "fixed" | "none";
  discountPercent: string;
  discountAmount: string;
  originalPrice: string;
  offerPrice: string;
  startsOn: string;
  endsOn: string;
  appliesTo: string[];
  imageUrl: string | null;
  terms: string;
  active: boolean;
};

const rupeesToPaise = (v: string) => (v.trim() ? Math.round(Number(v.replace(/[,₹\s]/g, "")) * 100) : null);
const paiseToRupees = (p: number | null | undefined) => (p ? String(p / 100) : "");

function draftToOffer(d: Draft): OfferLike {
  return {
    title: d.title.trim(),
    description: d.description.trim(),
    discountType: d.discountType,
    discountPercent: d.discountType === "percent" ? Number(d.discountPercent) || null : null,
    discountAmountPaise: d.discountType === "fixed" ? rupeesToPaise(d.discountAmount) : null,
    originalPricePaise: rupeesToPaise(d.originalPrice),
    offerPricePaise: rupeesToPaise(d.offerPrice),
    startsOn: d.startsOn,
    endsOn: d.endsOn,
    appliesTo: d.appliesTo,
    imageUrl: d.imageUrl,
    terms: d.terms.trim(),
    active: d.active,
  };
}

/** Create / edit an offer with a live card + WhatsApp preview before publishing. */
function OfferEditor({ offer, onClose, onSaved }: { offer: Offer | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n();
  const today = toBusinessDateKey(new Date());
  const [requestId] = useState(newId);
  const [d, setD] = useState<Draft>(() => ({
    title: offer?.title ?? "",
    description: offer?.description ?? "",
    discountType: offer?.discountType ?? "percent",
    discountPercent: offer?.discountPercent ? String(offer.discountPercent) : "",
    discountAmount: paiseToRupees(offer?.discountAmountPaise),
    originalPrice: paiseToRupees(offer?.originalPricePaise),
    offerPrice: paiseToRupees(offer?.offerPricePaise),
    startsOn: offer?.startsOn ?? today,
    endsOn: offer?.endsOn ?? today,
    appliesTo: [...(offer?.appliesTo ?? [])],
    imageUrl: offer?.imageUrl ?? null,
    terms: offer?.terms ?? "",
    active: offer?.active ?? true,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [serviceInput, setServiceInput] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const message = useOfferMessage();
  const o = draftToOffer(d);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setD((x) => ({ ...x, [k]: v }));
    setErrors((e) => ({ ...e, [k]: "" }));
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setUploadPct(0);
    try {
      const [url] = await uploadFiles([file], "offers", "image", (p) => setUploadPct(Math.round(p.fraction * 100)));
      if (url) set("imageUrl", url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("photos.failed"));
    } finally {
      setUploadPct(null);
    }
  };
  const addService = (name: string) => {
    const v = name.trim();
    if (v && !d.appliesTo.includes(v) && d.appliesTo.length < 12) set("appliesTo", [...d.appliesTo, v]);
    setServiceInput("");
  };

  const save = async () => {
    setSaving(true);
    const res = await runCommand<{ offerId: string }>("saveOffer", {
      ...(offer ? { offerId: offer.id } : { clientRequestId: `req_${requestId}` }),
      ...o,
      description: o.description ?? "",
      terms: o.terms ?? "",
    });
    setSaving(false);
    if (!res.ok) {
      const fe = res.error.fieldErrors ?? {};
      const map: Record<string, string> = { discountAmountPaise: "discountAmount", originalPricePaise: "originalPrice", offerPricePaise: "offerPrice" };
      setErrors(Object.fromEntries(Object.entries(fe).map(([k, v]) => [map[k] ?? k, v?.[0] ?? ""])));
      return toast.error(res.error.message);
    }
    toast.success(offer ? t("offers.updated") : t("offers.created"));
    onSaved();
  };

  const field = (k: keyof Draft, label: string, input: React.ReactNode, hint?: string) => (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {input}
      {errors[k] ? <span className="text-xs text-destructive">{errors[k]}</span> : hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto" closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{offer ? t("offers.editTitle") : t("offers.create")}</DialogTitle>
          <DialogDescription>{t("offers.editorHint")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-6 lg:grid-cols-[1fr_minmax(0,340px)]">
          <div className="space-y-4">
            {field("title", t("offers.fields.title"), <Input value={d.title} onChange={(e) => set("title", e.target.value)} maxLength={90} placeholder={t("offers.titlePlaceholder")} data-testid="offer-title" />)}
            {field("description", t("offers.fields.description"), <Textarea value={d.description} onChange={(e) => set("description", e.target.value)} rows={3} maxLength={600} />)}
            <div className="grid gap-4 sm:grid-cols-3">
              {field("discountType", t("offers.fields.discountType"), (
                <select value={d.discountType} onChange={(e) => set("discountType", e.target.value as Draft["discountType"])} className="h-10 rounded-md border border-input bg-background px-3 text-sm" data-testid="offer-discount-type">
                  <option value="percent">{t("offers.discount.percent")}</option>
                  <option value="fixed">{t("offers.discount.fixed")}</option>
                  <option value="none">{t("offers.discount.none")}</option>
                </select>
              ))}
              {d.discountType === "percent" ? field("discountPercent", t("offers.fields.percent"), <Input type="number" inputMode="numeric" min={1} max={95} value={d.discountPercent} onChange={(e) => set("discountPercent", e.target.value)} data-testid="offer-percent" />) : null}
              {d.discountType === "fixed" ? field("discountAmount", t("offers.fields.amount"), <Input inputMode="decimal" value={d.discountAmount} onChange={(e) => set("discountAmount", e.target.value)} placeholder="₹" />) : null}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {field("originalPrice", t("offers.fields.originalPrice"), <Input inputMode="decimal" value={d.originalPrice} onChange={(e) => set("originalPrice", e.target.value)} placeholder="₹ (optional)" />)}
              {field("offerPrice", t("offers.fields.offerPrice"), <Input inputMode="decimal" value={d.offerPrice} onChange={(e) => set("offerPrice", e.target.value)} placeholder="₹ (optional)" />)}
              {field("startsOn", t("offers.fields.startsOn"), <Input type="date" value={d.startsOn} onChange={(e) => set("startsOn", e.target.value)} data-testid="offer-start" />)}
              {field("endsOn", t("offers.fields.endsOn"), <Input type="date" min={d.startsOn} value={d.endsOn} onChange={(e) => set("endsOn", e.target.value)} data-testid="offer-end" />)}
            </div>
            {field("appliesTo", t("offers.fields.appliesTo"), (
              <div className="space-y-2">
                {d.appliesTo.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {d.appliesTo.map((s) => (
                      <button key={s} type="button" onClick={() => set("appliesTo", d.appliesTo.filter((x) => x !== s))} className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-xs text-primary-foreground">
                        {s} <XIcon className="size-3" />
                      </button>
                    ))}
                  </div>
                ) : null}
                <div className="flex gap-2">
                  <Input list="offer-services" value={serviceInput} onChange={(e) => setServiceInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addService(serviceInput); } }} placeholder={t("offers.servicesPlaceholder")} />
                  <Button type="button" variant="outline" onClick={() => addService(serviceInput)}>{t("offers.add")}</Button>
                </div>
                <datalist id="offer-services">{SERVICE_OPTIONS.map((s) => <option key={s} value={s} />)}</datalist>
              </div>
            ), t("offers.servicesHint"))}
            {field("imageUrl", t("offers.fields.banner"), (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} disabled={uploadPct !== null} data-testid="offer-banner">
                  {uploadPct !== null ? <><Loader2Icon className="animate-spin" /> {uploadPct}%</> : <><ImageIcon /> {d.imageUrl ? t("offers.changeBanner") : t("offers.uploadBanner")}</>}
                </Button>
                {d.imageUrl ? <Button type="button" variant="ghost" onClick={() => set("imageUrl", null)}>{t("common.remove")}</Button> : null}
                <input ref={fileRef} type="file" accept="image/*,.heic,.heif" className="sr-only" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
              </div>
            ), t("offers.bannerHint"))}
            {field("terms", t("offers.fields.terms"), <Textarea value={d.terms} onChange={(e) => set("terms", e.target.value)} rows={2} maxLength={800} placeholder={t("offers.termsPlaceholder")} />)}
            <label className="flex items-center justify-between gap-3 rounded-xl border border-border p-3 text-sm">
              <span><span className="block font-medium">{t("offers.fields.active")}</span><span className="text-xs text-muted-foreground">{t("offers.activeHint")}</span></span>
              <Switch checked={d.active} onCheckedChange={(v) => set("active", v)} />
            </label>
          </div>
          <div className="space-y-3 lg:sticky lg:top-0 lg:self-start">
            <p className="text-center text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("dprofile.preview")}</p>
            <OfferCard offer={o} status={offerStatus(o, today)} preview />
            <ChatPreview text={message(o)} name={t("offers.customer")} />
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
          <Button onClick={() => void save()} disabled={saving || uploadPct !== null} className="press-effect" data-testid="offer-save">
            {saving ? <Loader2Icon className="animate-spin" /> : null} {offer ? t("common.saveChanges") : t("offers.publish")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Share an offer: pick a customer (or none, to choose a chat/group in WhatsApp), review/edit the
 * message, then open WhatsApp / WhatsApp Web, copy it, or use the phone's share sheet. Nothing is sent
 * automatically.
 */
function OfferShareDialog({ offer, onClose }: { offer: Offer; onClose: () => void }) {
  const { t } = useI18n();
  const message = useOfferMessage();
  const [text, setText] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [q, setQ] = useState("");
  const customers = useLiveCollection<CustomerProfileDoc>("customerProfiles", [orderBy("updatedAt", "desc")], [], 300);
  const body = text ?? message(offer);
  const digits = normalizeWaPhone(phone);
  const appLink = digits ? `https://wa.me/91${digits}?text=${encodeURIComponent(body)}` : `https://wa.me/?text=${encodeURIComponent(body)}`;
  const webLink = digits ? `https://web.whatsapp.com/send?phone=91${digits}&text=${encodeURIComponent(body)}` : `https://web.whatsapp.com/send?text=${encodeURIComponent(body)}`;
  const matches = useMemo(() => {
    const w = q.trim().toLowerCase();
    if (!w) return [];
    const qd = w.replace(/\D/g, "");
    return (customers.data ?? []).filter((c) => c.name?.toLowerCase().includes(w) || (qd.length >= 3 && c.phone?.includes(qd))).slice(0, 6);
  }, [customers.data, q]);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto" closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><WhatsAppGlyph className="size-5 text-[#25D366]" /> {t("offers.shareTitle")}</DialogTitle>
          <DialogDescription>{offer.title}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 md:grid-cols-[1fr_minmax(0,300px)]">
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium" htmlFor="offer-customer">{t("offers.sendTo")}</label>
              <Input id="offer-customer" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("offers.searchCustomer")} />
              {matches.length ? (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {matches.map((c) => (
                    <li key={c.id}>
                      <button type="button" className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => { setPhone(c.phone); setQ(""); }}>
                        <span className="font-medium">{c.name}</span><span className="text-xs text-muted-foreground">{c.phone}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <Input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t("offers.mobileOptional")} data-testid="offer-phone" />
              <p className={cn("text-xs", phone && !digits ? "text-destructive" : "text-muted-foreground")}>{phone && !digits ? t("wa.invalidPhone") : digits ? t("wa.manualSend", { phone: `+91 ${digits}` }) : t("offers.noNumberHint")}</p>
            </div>
            <Textarea rows={12} value={body} onChange={(e) => setText(e.target.value)} className="text-sm" data-testid="offer-text" />
          </div>
          <ChatPreview text={body} name={t("offers.customer")} />
        </div>
        <p className="rounded-lg bg-[#25D366]/10 px-3 py-2 text-xs">{t("wa.accountNote", { number: "+91 91824 57516" })}</p>
        <div className="grid gap-2 sm:grid-cols-4">
          <Button asChild size="lg" className="h-11 bg-[#25D366] text-white hover:bg-[#1ebe5b] sm:col-span-1" disabled={!!phone && !digits} data-testid="offer-open-app">
            <a href={appLink} target="_blank" rel="noopener noreferrer"><SmartphoneIcon className="size-4" /> {t("wa.open")}</a>
          </Button>
          <Button asChild size="lg" variant="outline" className="h-11 border-[#25D366] text-[#128C7E]" data-testid="offer-open-web">
            <a href={webLink} target="_blank" rel="noopener noreferrer"><MonitorIcon className="size-4" /> {t("wa.openWeb")}</a>
          </Button>
          <Button size="lg" variant="outline" className="h-11" onClick={() => void navigator.clipboard?.writeText(body).then(() => toast.success(t("wa.copied")), () => toast.error(t("wa.copyFailed")))} data-testid="offer-copy">
            <CopyIcon /> {t("wa.copy")}
          </Button>
          <Button size="lg" variant="outline" className="h-11" disabled={!canShare} onClick={() => void navigator.share?.({ title: offer.title, text: body }).catch(() => undefined)} data-testid="offer-native-share">
            <Share2Icon /> {t("dprofile.share")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
