"use client";

import {
  DEFAULT_LAPTOP_PROMO_TEMPLATE,
  DEFAULT_OFFER_TEMPLATE,
  DEFAULT_WA_TEMPLATES,
  LAPTOP_PROMO_PLACEHOLDERS,
  laptopPromoVariables,
  renderPromoMessage,
  type LaptopForPromo,
  GOOGLE_REVIEW_URL,
  OFFER_PLACEHOLDERS,
  offerVariables,
  renderOfferMessage,
  renderWaTemplate,
  WA_PLACEHOLDERS,
  WA_REVIEW_TEMPLATES,
  WA_TEMPLATE_KEYS,
  type OfferLike,
} from "@lsc/business-rules";
import { BUSINESS_DEFAULTS } from "@/config/business";
import { saveWhatsAppTemplatesSchema } from "@lsc/validation";
import { LayoutGridIcon, Loader2Icon, PencilIcon, RotateCcwIcon, StarIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { PortalPage } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { useReady } from "@/features/admin/operations";
import { runCommand } from "@/lib/api/client";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { ChatPreview, resolveTemplates, shopVariables, useBusinessSettings, WhatsAppGlyph } from "./whatsapp";

const SAMPLE = {
  customerName: "Ravi Kumar",
  repairId: "RLR-101",
  laptop: "HP Pavilion 15",
  problem: "Screen flickering and battery not charging",
  estimate: "₹2,500",
  paidAmount: "₹2,500",
  balance: "Nil (fully paid)",
  status: "Received",
  trackingLink: "https://laptoprefix.in/track?id=RLR-101",
  reviewLink: GOOGLE_REVIEW_URL,
};

const EDIT_KEYS = [...WA_TEMPLATE_KEYS, "offer", "laptop"] as const;
type EditKey = (typeof EDIT_KEYS)[number];

const SAMPLE_LAPTOP: LaptopForPromo = {
  title: "Dell Latitude 5420 — i5 11th Gen",
  slug: "dell-latitude-5420",
  condition: "excellent",
  pricePaise: 3200000,
  originalPricePaise: 3800000,
  priceNegotiable: true,
  images: [],
  specifications: { processorBrand: "Intel", processorModel: "Core i5-1145G7", processorGeneration: "11th Gen", ramGb: 16, storageType: "ssd", storageGb: 512, displaySizeInches: 14, operatingSystem: "Windows 11 Pro" },
  warranty: { available: true, durationMonths: 3, description: null },
};

const SAMPLE_OFFER: OfferLike = {
  title: "Laptop Service Festival Offer",
  description: "Full laptop cleaning, thermal paste and health check.",
  discountType: "percent",
  discountPercent: 20,
  originalPricePaise: 150000,
  offerPricePaise: 120000,
  startsOn: "2026-12-10",
  endsOn: "2026-12-31",
  appliesTo: ["Laptop servicing", "Thermal paste"],
  imageUrl: null,
  terms: "Valid on walk-in service only.",
  active: true,
};

/** Owner edits the four WhatsApp Click-to-Chat templates with a live phone-style preview. */
export function WhatsAppTemplatesEditor() {
  const { t } = useI18n();
  const { has } = useReady();
  const settings = useBusinessSettings();
  const [key, setKey] = useState<EditKey>("received");
  const [draft, setDraft] = useState<Partial<Record<EditKey, string>>>({});
  const [saving, setSaving] = useState(false);
  const [gallery, setGallery] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const canEdit = has("whatsapp.manage");

  if (settings.status === "loading") {
    return (
      <PortalPage title={t("wa.templatesTitle")} description={t("wa.templatesHint")}>
        <div className="skeleton-shimmer h-96 rounded-2xl bg-muted" />
      </PortalPage>
    );
  }
  const saved: Record<EditKey, string> = {
    ...resolveTemplates(settings.data),
    offer: settings.data?.whatsappTemplates?.offer?.trim() || DEFAULT_OFFER_TEMPLATE,
    laptop: settings.data?.whatsappTemplates?.laptop?.trim() || DEFAULT_LAPTOP_PROMO_TEMPLATE,
  };
  const all = { ...saved, ...draft } as Record<EditKey, string>;
  const dirty = EDIT_KEYS.some((k) => draft[k] !== undefined && draft[k] !== saved[k]);
  const shop = shopVariables(settings.data);
  const mapLink = settings.data?.profile?.mapUrl || BUSINESS_DEFAULTS.mapUrl;
  const render = (k: EditKey) =>
    k === "offer"
      ? renderOfferMessage(all.offer, offerVariables(SAMPLE_OFFER, { ...shop, mapLink }))
      : k === "laptop"
        ? renderPromoMessage(all.laptop, laptopPromoVariables(SAMPLE_LAPTOP, { ...shop, mapLink, siteUrl: "https://laptoprefix.in" }))
        : renderWaTemplate(all[k], { ...SAMPLE, ...shop });
  const defaults: Record<EditKey, string> = { ...DEFAULT_WA_TEMPLATES, offer: DEFAULT_OFFER_TEMPLATE, laptop: DEFAULT_LAPTOP_PROMO_TEMPLATE };
  const preview = render(key);

  const insert = (token: string) => {
    const el = area.current;
    const text = all[key];
    const at = el ? el.selectionStart : text.length;
    const next = `${text.slice(0, at)}{${token}}${text.slice(el ? el.selectionEnd : at)}`;
    setDraft((d) => ({ ...d, [key]: next }));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length + 2, at + token.length + 2);
    });
  };

  const save = async () => {
    const parsed = saveWhatsAppTemplatesSchema.safeParse(Object.fromEntries(EDIT_KEYS.filter((k) => draft[k] !== undefined).map((k) => [k, draft[k]])));
    if (!parsed.success) return toast.error(t("wa.templateTooShort"));
    setSaving(true);
    const res = await runCommand("saveWhatsAppTemplates", parsed.data);
    setSaving(false);
    if (!res.ok) return toast.error(res.error.message);
    setDraft({});
    toast.success(t("wa.templatesSaved"));
  };

  return (
    <PortalPage
      title={t("wa.templatesTitle")}
      description={t("wa.templatesHint")}
      actions={
        <>
          <Button variant="outline" onClick={() => setGallery((g) => !g)} data-testid="wa-preview-all">
            {gallery ? <PencilIcon /> : <LayoutGridIcon />} {gallery ? t("wa.editOne") : t("wa.previewAll")}
          </Button>
          {canEdit ? (
            <Button onClick={() => void save()} disabled={!dirty || saving} className="press-effect" data-testid="wa-templates-save">
              {saving ? <Loader2Icon className="animate-spin" /> : null} {t("common.saveChanges")}
            </Button>
          ) : null}
        </>
      }
    >
      {settings.status === "error" ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
          Could not load saved WhatsApp templates ({settings.error?.message ?? "unknown error"}). Showing default templates.
        </div>
      ) : null}
      <Card className="border-[#25D366]/30 bg-[#25D366]/5">
        <CardContent className="flex items-start gap-3 p-4 text-sm">
          <WhatsAppGlyph className="mt-0.5 size-5 shrink-0 text-[#25D366]" />
          <p>{t("wa.howItWorks")}</p>
        </CardContent>
      </Card>
      {gallery ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="wa-gallery">
          {EDIT_KEYS.map((k) => (
            <div key={k} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">{t(`wa.templates.${k}`)}</p>
                <div className="flex items-center gap-1.5">
                  {k !== "offer" && k !== "laptop" && WA_REVIEW_TEMPLATES.includes(k) ? <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700"><StarIcon className="size-3" /> {t("wa.reviewBadge")}</span> : null}
                  <Button variant="ghost" size="sm" onClick={() => { setKey(k); setGallery(false); }}><PencilIcon /> {t("wa.editOne")}</Button>
                </div>
              </div>
              <ChatPreview text={render(k)} name={SAMPLE.customerName} />
            </div>
          ))}
        </div>
      ) : (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_minmax(0,340px)]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>{t(`wa.templates.${key}`)}</CardTitle>
              <CardDescription>{t("wa.placeholdersHint")}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 sm:grid-cols-3" role="tablist">
              {EDIT_KEYS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={k === key}
                  onClick={() => setKey(k)}
                  data-testid={`wa-edit-${k}`}
                  className={cn("rounded-lg px-2 py-1.5 text-xs font-medium transition-all", k === key ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}
                >
                  {t(`wa.templates.${k}`)}
                  {draft[k] !== undefined && draft[k] !== saved[k] ? " •" : ""}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(key === "offer" ? OFFER_PLACEHOLDERS : key === "laptop" ? LAPTOP_PROMO_PLACEHOLDERS : WA_PLACEHOLDERS).map((p) => (
                <button key={p} type="button" disabled={!canEdit} onClick={() => insert(p)} className="rounded-full border border-border bg-background px-2.5 py-1 font-mono text-[11px] text-primary transition-colors hover:border-primary disabled:opacity-50">
                  {`{${p}}`}
                </button>
              ))}
            </div>
            <Textarea ref={area} rows={16} value={all[key]} readOnly={!canEdit} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} className="text-sm" data-testid="wa-template-text" />
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{all[key].length} / 1500</span>
              {canEdit && all[key] !== defaults[key] ? (
                <Button variant="ghost" size="sm" onClick={() => setDraft((d) => ({ ...d, [key]: defaults[key] }))}>
                  <RotateCcwIcon /> {t("wa.restoreDefault")}
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
        <div className="lg:sticky lg:top-20 lg:self-start">
          <p className="mb-2 text-center text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("dprofile.preview")}</p>
          <ChatPreview text={preview} name={SAMPLE.customerName} />
        </div>
      </div>
      )}
    </PortalPage>
  );
}
