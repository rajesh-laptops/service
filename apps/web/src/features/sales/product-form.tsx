"use client";

import { productDiscountPercent } from "@lsc/business-rules";
import { PRODUCT_BRANDS, PRODUCT_CATEGORIES, PRODUCT_CONDITIONS, PRODUCT_STORAGE_TYPES } from "@lsc/constants";
import type { DealerProfile } from "@lsc/shared-types";
import { saveDealerProductSchema, toFieldErrors } from "@lsc/validation";
import { AlertTriangleIcon, EyeIcon, InfoIcon, Loader2Icon, SaveIcon, SendIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea, inputClassName } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/features/auth/auth-provider";
import { useCommand } from "@/hooks/use-command";
import { useLiveDoc } from "@/lib/data/firestore-hooks";
import { notifyApiError } from "@/lib/feedback/notify";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import { formatPhone } from "@/lib/utils/format";
import { ProductImageUploader } from "./image-uploader";
import { ApprovalStatusBadge, PriceBlock, newProductId, salesLabel, specRows, type ProductRow } from "./shared";

/* ----------------------------- form state model ----------------------------- */

const SPEC_TEXT = ["processorBrand", "processorModel", "processorGeneration", "ramType", "graphics", "displayResolution", "operatingSystem", "batteryCondition", "keyboardLayout", "colour"] as const;
const SPEC_NUM = ["ramGb", "storageGb", "graphicsMemoryGb", "displaySizeInches", "weightKg"] as const;

interface FormState {
  title: string;
  brand: string;
  model: string;
  category: string;
  condition: string;
  shortDescription: string;
  description: string;
  specs: Record<(typeof SPEC_TEXT)[number] | (typeof SPEC_NUM)[number] | "storageType", string>;
  price: string;
  originalPrice: string;
  priceNegotiable: boolean;
  offerDescription: string;
  images: string[];
  availability: "available" | "unavailable";
  quantity: string;
  warrantyAvailable: boolean;
  warrantyMonths: string;
  warrantyDescription: string;
  returnPolicy: string;
}

const emptySpecs = (): FormState["specs"] => Object.fromEntries([...SPEC_TEXT, ...SPEC_NUM, "storageType"].map((k) => [k, ""])) as FormState["specs"];

function fromProduct(p: ProductRow): FormState {
  const s = p.specifications;
  const specs = emptySpecs();
  for (const k of SPEC_TEXT) specs[k] = s[k] ?? "";
  for (const k of SPEC_NUM) specs[k] = s[k] != null ? String(s[k]) : "";
  specs.storageType = s.storageType ?? "";
  return {
    title: p.title,
    brand: p.brand,
    model: p.model,
    category: p.category,
    condition: p.condition,
    shortDescription: p.shortDescription,
    description: p.description,
    specs,
    price: String(p.pricePaise / 100),
    originalPrice: p.originalPricePaise ? String(p.originalPricePaise / 100) : "",
    priceNegotiable: p.priceNegotiable,
    offerDescription: p.offerDescription ?? "",
    images: p.images ?? [],
    availability: p.availability === "unavailable" ? "unavailable" : "available",
    quantity: String(p.quantity ?? 1),
    warrantyAvailable: p.warranty?.available ?? false,
    warrantyMonths: p.warranty?.durationMonths ? String(p.warranty.durationMonths) : "",
    warrantyDescription: p.warranty?.description ?? "",
    returnPolicy: p.returnPolicy ?? "",
  };
}

const blank = (): FormState => ({
  title: "",
  brand: "",
  model: "",
  category: "",
  condition: "",
  shortDescription: "",
  description: "",
  specs: emptySpecs(),
  price: "",
  originalPrice: "",
  priceNegotiable: false,
  offerDescription: "",
  images: [],
  availability: "available",
  quantity: "1",
  warrantyAvailable: false,
  warrantyMonths: "",
  warrantyDescription: "",
  returnPolicy: "",
});

const num = (v: string): number | null => {
  const s = v.trim().replace(/,/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};
const rupeesToPaise = (v: string): number | null => {
  const n = num(v);
  return n === null ? null : Number.isNaN(n) ? NaN : Math.round(n * 100);
};

function toInput(productId: string, f: FormState) {
  const specifications: Record<string, unknown> = {};
  for (const k of SPEC_TEXT) specifications[k] = f.specs[k].trim() || null;
  for (const k of SPEC_NUM) specifications[k] = num(f.specs[k]);
  specifications.storageType = f.specs.storageType || null;
  return {
    productId,
    title: f.title,
    brand: f.brand || undefined,
    model: f.model,
    category: f.category || undefined,
    condition: f.condition || undefined,
    shortDescription: f.shortDescription,
    description: f.description,
    specifications,
    pricePaise: rupeesToPaise(f.price) ?? undefined,
    originalPricePaise: rupeesToPaise(f.originalPrice),
    priceNegotiable: f.priceNegotiable,
    offerDescription: f.offerDescription.trim() || null,
    images: f.images,
    availability: f.availability,
    quantity: num(f.quantity) ?? 1,
    warranty: { available: f.warrantyAvailable, durationMonths: f.warrantyAvailable ? num(f.warrantyMonths) : null, description: f.warrantyAvailable ? f.warrantyDescription.trim() || null : null },
    returnPolicy: f.returnPolicy.trim() || null,
  };
}

/* ------------------------------- field shells ------------------------------- */

function Field({ id, label, error, hint, optional, children, className }: { id: string; label: string; error?: string; hint?: ReactNode; optional?: boolean; children: ReactNode; className?: string }) {
  const { t } = useI18n();
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-sm font-medium text-foreground">
        <span>{label}</span>
        {optional ? <span className="text-xs font-normal text-muted-foreground">{t("sales.form.optional")}</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="animate-in fade-in-0 slide-in-from-top-1 text-xs font-medium text-destructive duration-200 motion-reduce:animate-none">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function Section({ title, description, children, index }: { title: string; description?: ReactNode; children: ReactNode; index: number }) {
  return (
    <Card className="animate-in fade-in-0 slide-in-from-bottom-2 duration-300 motion-reduce:animate-none" style={{ animationDelay: `${index * 40}ms`, animationFillMode: "both" }}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <span className="flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-soft-foreground">{index}</span>
          {title}
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/* ---------------------------------- form ------------------------------------ */

export function ProductForm({ productId: existingId }: { productId?: string }) {
  const { t } = useI18n();
  const { profile } = useAuth();
  const did = profile?.dealerId ?? null;
  const existing = useLiveDoc<ProductRow>(existingId ? `dealerProducts/${existingId}` : null, [existingId]);
  const dealer = useLiveDoc<DealerProfile>(did ? `dealerProfiles/${did}` : null, [did]);

  if (existingId) {
    if (existing.status === "loading") return <LoadingSkeleton rows={8} />;
    if (existing.status === "error") return <ErrorState title={t("sales.list.loadError")} />;
    if (!existing.data) return <ErrorState title={t("sales.detail.notFound")} />;
  }
  if (!did) return <LoadingSkeleton rows={8} />;
  return <ProductFormInner key={existingId ?? "new"} did={did} existing={existing.data ?? null} dealer={dealer.data ?? null} />;
}

function ProductFormInner({ did, existing, dealer }: { did: string; existing: ProductRow | null; dealer: DealerProfile | null }) {
  const { t } = useI18n();
  const router = useRouter();
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const [productId] = useState(() => existing?.id ?? newProductId());
  const [f, setF] = useState<FormState>(() => (existing ? fromProduct(existing) : blank()));
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [uploadsBusy, setUploadsBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [busy, setBusy] = useState<null | "save" | "submit">(null);
  const topRef = useRef<HTMLDivElement>(null);
  const save = useCommand<{ productId: string; approvalStatus: string; reapprovalRequired: boolean }>("saveDealerProduct", { silent: true });
  const submit = useCommand("submitDealerProduct", { success: t("sales.form.submitted") });

  const status = existing?.approvalStatus ?? "DRAFT";
  const locked = !!existing && (existing.approvalStatus === "ARCHIVED" || existing.availability === "sold");
  const canSubmit = ["DRAFT", "CHANGES_REQUESTED", "REJECTED"].includes(status);
  const isLive = existing?.approvalStatus === "APPROVED";

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const setSpec = (k: keyof FormState["specs"], v: string) => setF((s) => ({ ...s, specs: { ...s.specs, [k]: v } }));
  const err = (path: string) => {
    const k = errors[path]?.[0];
    return k ? (k.startsWith("validation.") ? t(k as TranslationKey) : k) : undefined;
  };
  const a11y = (name: string) => ({ id: id(name), "aria-invalid": !!errors[name] || undefined, "aria-describedby": errors[name] ? `${id(name)}-error` : undefined });

  const pricePaise = rupeesToPaise(f.price);
  const originalPaise = rupeesToPaise(f.originalPrice);
  const discount = pricePaise && originalPaise && !Number.isNaN(pricePaise) && !Number.isNaN(originalPaise) ? productDiscountPercent(pricePaise, originalPaise) : null;

  // Warn before leaving with unsaved changes.
  const initial = useMemo(() => JSON.stringify(existing ? fromProduct(existing) : blank()), [existing]);
  const dirty = JSON.stringify(f) !== initial;
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const validate = () => {
    const parsed = saveDealerProductSchema.safeParse(toInput(productId, f));
    if (!parsed.success) {
      setErrors(toFieldErrors(parsed.error));
      topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return null;
    }
    setErrors({});
    return parsed.data;
  };

  const doSave = async (): Promise<boolean> => {
    if (uploadsBusy) return false;
    const data = validate();
    if (!data) return false;
    const res = await save.run(data);
    if (!res.ok) {
      setErrors(res.error.fieldErrors ?? {});
      notifyApiError(t, res.error);
      return false;
    }
    toast.success(res.data.reapprovalRequired ? t("sales.form.reapprovalDone") : existing ? t("sales.form.changesSaved") : t("sales.form.draftSaved"));
    return true;
  };

  const onSave = async () => {
    setBusy("save");
    try {
      if (await doSave()) router.replace(`/dealer/laptops/${productId}`);
    } finally {
      setBusy(null);
    }
  };

  const onSubmitForApproval = async () => {
    setConfirmSubmit(false);
    setBusy("submit");
    try {
      if (!(await doSave())) return;
      const res = await submit.run({ productId });
      if (res.ok) router.replace(`/dealer/laptops/${productId}`);
      else if (res.error.fieldErrors) setErrors(res.error.fieldErrors);
    } finally {
      setBusy(null);
    }
  };

  if (locked) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3 py-6">
          <p className="flex items-center gap-2 text-sm text-foreground">
            <AlertTriangleIcon className="size-4 text-warning" aria-hidden /> {t("sales.form.notEditable")}
          </p>
          <Button asChild variant="outline">
            <Link href={`/dealer/laptops/${existing!.id}`}>{t("sales.detail.back")}</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const textSpec = (k: (typeof SPEC_TEXT)[number], placeholder?: string) => (
    <Field id={id(`specifications.${k}`)} label={t(`sales.form.${k}` as TranslationKey)} optional error={err(`specifications.${k}`)}>
      <Input {...a11y(`specifications.${k}`)} value={f.specs[k]} placeholder={placeholder} onChange={(e) => setSpec(k, e.target.value)} />
    </Field>
  );
  const numSpec = (k: (typeof SPEC_NUM)[number], step = "1") => (
    <Field id={id(`specifications.${k}`)} label={t(`sales.form.${k}` as TranslationKey)} optional error={err(`specifications.${k}`)}>
      <Input {...a11y(`specifications.${k}`)} type="number" inputMode="decimal" min="0" step={step} value={f.specs[k]} onChange={(e) => setSpec(k, e.target.value)} />
    </Field>
  );
  const select = (name: string, value: string, onChange: (v: string) => void, options: readonly string[], label: (v: string) => string) => (
    <select {...a11y(name)} className={inputClassName} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t("sales.form.select")}</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {label(o)}
        </option>
      ))}
    </select>
  );

  const errorCount = Object.keys(errors).length;

  return (
    <div className="space-y-5 pb-24 sm:pb-0" ref={topRef}>
      {existing ? (
        <div className="flex flex-wrap items-center gap-2">
          <ApprovalStatusBadge status={existing.approvalStatus} />
          {existing.reviewNote ? (
            <p className="w-full rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-foreground">
              <span className="font-medium">{t("sales.form.reviewNote")}:</span> {existing.reviewNote}
            </p>
          ) : null}
        </div>
      ) : null}
      {isLive ? (
        <p className="flex gap-2 rounded-lg border border-primary/30 bg-primary-soft/50 px-3 py-2.5 text-sm text-foreground">
          <InfoIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {t("sales.form.reapprovalNotice")}
        </p>
      ) : null}
      {errorCount ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          {t("sales.form.fixErrors")}
        </p>
      ) : null}

      <Section index={1} title={t("sales.form.basic")} description={t("sales.form.basicHint")}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id={id("title")} label={t("sales.form.title")} error={err("title")} className="sm:col-span-2">
            <Input {...a11y("title")} value={f.title} maxLength={120} placeholder={t("sales.form.titlePlaceholder")} onChange={(e) => set("title", e.target.value)} />
          </Field>
          <Field id={id("brand")} label={t("sales.form.brand")} error={err("brand")}>
            {select("brand", f.brand, (v) => set("brand", v), PRODUCT_BRANDS, (v) => salesLabel.brand(t, v))}
          </Field>
          <Field id={id("model")} label={t("sales.form.model")} error={err("model")}>
            <Input {...a11y("model")} value={f.model} maxLength={80} onChange={(e) => set("model", e.target.value)} />
          </Field>
          <Field id={id("category")} label={t("sales.form.category")} error={err("category")}>
            {select("category", f.category, (v) => set("category", v), PRODUCT_CATEGORIES, (v) => salesLabel.category(t, v))}
          </Field>
          <Field id={id("condition")} label={t("sales.form.condition")} error={err("condition")}>
            {select("condition", f.condition, (v) => set("condition", v), PRODUCT_CONDITIONS, (v) => salesLabel.condition(t, v))}
          </Field>
          <Field id={id("shortDescription")} label={t("sales.form.shortDescription")} error={err("shortDescription")} hint={t("sales.form.shortDescriptionHint")} className="sm:col-span-2">
            <Input {...a11y("shortDescription")} value={f.shortDescription} maxLength={200} onChange={(e) => set("shortDescription", e.target.value)} />
          </Field>
          <Field id={id("description")} label={t("sales.form.description")} error={err("description")} className="sm:col-span-2">
            <Textarea {...a11y("description")} rows={6} value={f.description} maxLength={4000} onChange={(e) => set("description", e.target.value)} />
          </Field>
        </div>
      </Section>

      <Section index={2} title={t("sales.form.specs")} description={t("sales.form.specsHint")}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {textSpec("processorBrand", "Intel / AMD / Apple")}
          {textSpec("processorModel", "Core i5-1135G7")}
          {textSpec("processorGeneration", "11th Gen")}
          {numSpec("ramGb")}
          {textSpec("ramType", "DDR4")}
          <Field id={id("specifications.storageType")} label={t("sales.form.storageType")} optional error={err("specifications.storageType")}>
            {select("specifications.storageType", f.specs.storageType, (v) => setSpec("storageType", v), PRODUCT_STORAGE_TYPES, (v) => salesLabel.storageType(t, v))}
          </Field>
          {numSpec("storageGb")}
          {textSpec("graphics", "Intel Iris Xe")}
          {numSpec("graphicsMemoryGb")}
          {numSpec("displaySizeInches", "0.1")}
          {textSpec("displayResolution", "1920 × 1080")}
          {textSpec("operatingSystem", "Windows 11")}
          {textSpec("batteryCondition")}
          {textSpec("keyboardLayout")}
          {textSpec("colour")}
          {numSpec("weightKg", "0.01")}
        </div>
      </Section>

      <Section index={3} title={t("sales.form.pricing")} description={t("sales.form.pricingHint")}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id={id("pricePaise")} label={t("sales.form.price")} error={err("pricePaise")}>
            <Input {...a11y("pricePaise")} type="number" inputMode="numeric" min="1" step="1" value={f.price} onChange={(e) => set("price", e.target.value)} />
          </Field>
          <Field id={id("originalPricePaise")} label={t("sales.form.originalPrice")} optional error={err("originalPricePaise")} hint={t("sales.form.originalPriceHint")}>
            <Input {...a11y("originalPricePaise")} type="number" inputMode="numeric" min="1" step="1" value={f.originalPrice} onChange={(e) => set("originalPrice", e.target.value)} />
          </Field>
          <p className="text-sm text-muted-foreground sm:col-span-2" aria-live="polite">
            {discount ? t("sales.form.discountShown", { percent: discount }) : t("sales.form.noDiscount")}
          </p>
          <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 sm:col-span-2">
            <span className="text-sm font-medium">{t("sales.form.priceNegotiable")}</span>
            <Switch checked={f.priceNegotiable} onCheckedChange={(v) => set("priceNegotiable", v)} aria-label={t("sales.form.priceNegotiable")} />
          </label>
          <Field id={id("offerDescription")} label={t("sales.form.offerDescription")} optional error={err("offerDescription")} className="sm:col-span-2">
            <Input {...a11y("offerDescription")} value={f.offerDescription} maxLength={300} placeholder={t("sales.form.offerPlaceholder")} onChange={(e) => set("offerDescription", e.target.value)} />
          </Field>
        </div>
      </Section>

      <Section index={4} title={t("sales.form.images")}>
        <ProductImageUploader dealerId={did} productId={productId} value={f.images} onChange={(v) => set("images", v)} onBusyChange={setUploadsBusy} invalid={!!errors.images} />
        {err("images") ? <p className="mt-2 text-xs font-medium text-destructive">{err("images")}</p> : null}
      </Section>

      <Section index={5} title={t("sales.form.availabilityWarranty")}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id={id("availability")} label={t("sales.form.availability")} error={err("availability")}>
            <select {...a11y("availability")} className={inputClassName} value={f.availability} onChange={(e) => set("availability", e.target.value as FormState["availability"])}>
              <option value="available">{t("sales.availability.available")}</option>
              <option value="unavailable">{t("sales.availability.unavailable")}</option>
            </select>
          </Field>
          <Field id={id("quantity")} label={t("sales.form.quantity")} error={err("quantity")}>
            <Input {...a11y("quantity")} type="number" inputMode="numeric" min="1" max="999" step="1" value={f.quantity} onChange={(e) => set("quantity", e.target.value)} />
          </Field>
          <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 sm:col-span-2">
            <span className="text-sm font-medium">{t("sales.form.warrantyAvailable")}</span>
            <Switch checked={f.warrantyAvailable} onCheckedChange={(v) => set("warrantyAvailable", v)} aria-label={t("sales.form.warrantyAvailable")} />
          </label>
          {f.warrantyAvailable ? (
            <>
              <Field id={id("warranty.durationMonths")} label={t("sales.form.warrantyMonths")} error={err("warranty.durationMonths")} className="animate-in fade-in-0 duration-200 motion-reduce:animate-none">
                <Input {...a11y("warranty.durationMonths")} type="number" inputMode="numeric" min="1" max="60" value={f.warrantyMonths} onChange={(e) => set("warrantyMonths", e.target.value)} />
              </Field>
              <Field id={id("warranty.description")} label={t("sales.form.warrantyDescription")} optional error={err("warranty.description")} className="animate-in fade-in-0 duration-200 motion-reduce:animate-none">
                <Input {...a11y("warranty.description")} value={f.warrantyDescription} maxLength={500} onChange={(e) => set("warrantyDescription", e.target.value)} />
              </Field>
            </>
          ) : null}
          <Field id={id("returnPolicy")} label={t("sales.form.returnPolicy")} optional error={err("returnPolicy")} className="sm:col-span-2">
            <Textarea {...a11y("returnPolicy")} rows={2} value={f.returnPolicy} maxLength={500} onChange={(e) => set("returnPolicy", e.target.value)} />
          </Field>
        </div>
      </Section>

      <Section index={6} title={t("sales.form.contact")} description={t("sales.form.contactHint")}>
        {dealer ? (
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">{t("sales.detail.dealer")}</dt>
              <dd className="font-medium">{dealer.businessName}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("sales.enquiries.phone")}</dt>
              <dd className="font-medium tabular-nums">{formatPhone(dealer.phone.startsWith("+") ? dealer.phone : `+91${dealer.phone}`)}</dd>
            </div>
            <div className="sm:col-span-2">
              <dd className="text-muted-foreground">
                {dealer.address}, {dealer.city}
              </dd>
            </div>
          </dl>
        ) : (
          <LoadingSkeleton rows={2} />
        )}
      </Section>

      {/* Sticky on phones so the main actions are always reachable. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 p-3 backdrop-blur sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => router.push(existing ? `/dealer/laptops/${existing.id}` : "/dealer/laptops")}>
            {t("sales.form.cancel")}
          </Button>
          <Button type="button" variant="outline" onClick={() => validate() && setPreviewOpen(true)}>
            <EyeIcon /> <span className="hidden sm:inline">{t("sales.form.preview")}</span>
          </Button>
          <Button type="button" variant={canSubmit ? "outline" : "default"} disabled={!!busy || uploadsBusy} onClick={() => void onSave()} data-testid="product-save">
            {busy === "save" ? <Loader2Icon className="animate-spin" /> : <SaveIcon />} {canSubmit ? t("sales.form.saveDraft") : t("sales.form.saveChanges")}
          </Button>
          {canSubmit ? (
            <Button type="button" disabled={!!busy || uploadsBusy} onClick={() => validate() && setConfirmSubmit(true)} data-testid="product-submit">
              {busy === "submit" ? <Loader2Icon className="animate-spin" /> : <SendIcon />} {t("sales.form.submit")}
            </Button>
          ) : null}
        </div>
        {uploadsBusy ? <p className="mt-1 text-right text-xs text-muted-foreground">{t("sales.form.uploadsPending")}</p> : null}
      </div>

      <ConfirmDialog open={confirmSubmit} onOpenChange={setConfirmSubmit} title={t("sales.actions.confirmSubmitTitle")} description={t("sales.actions.confirmSubmitBody")} confirmLabel={t("sales.form.submit")} cancelLabel={t("sales.form.cancel")} onConfirm={() => void onSubmitForApproval()} />

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto" closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{t("sales.form.previewTitle")}</DialogTitle>
            <DialogDescription>{t("sales.form.previewDescription")}</DialogDescription>
          </DialogHeader>
          <PreviewSummary productId={productId} f={f} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewOpen(false)}>
              {t("common.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PreviewSummary({ productId, f }: { productId: string; f: FormState }) {
  const { t } = useI18n();
  const parsed = saveDealerProductSchema.safeParse(toInput(productId, f));
  if (!parsed.success) return null;
  const d = parsed.data;
  const rows = specRows(d.specifications, t);
  return (
    <div className="space-y-4 text-sm">
      <div>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          {salesLabel.category(t, d.category)} · {salesLabel.condition(t, d.condition)}
        </p>
        <h3 className="mt-1 text-lg font-semibold">{d.title}</h3>
        <p className="text-muted-foreground">
          {salesLabel.brand(t, d.brand)} {d.model}
        </p>
      </div>
      <PriceBlock pricePaise={d.pricePaise} originalPricePaise={d.originalPricePaise} discountPercent={productDiscountPercent(d.pricePaise, d.originalPricePaise)} negotiable={d.priceNegotiable} />
      {d.offerDescription ? <p className="font-medium text-primary">{d.offerDescription}</p> : null}
      <p>{d.shortDescription}</p>
      <p className="whitespace-pre-line text-muted-foreground">{d.description}</p>
      {rows.length ? (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {rows.map((r) => (
            <div key={r.label} className="flex justify-between gap-3 border-b border-border/60 py-1">
              <dt className="text-muted-foreground">{r.label}</dt>
              <dd className="text-right font-medium">{r.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <p>
        <span className="text-muted-foreground">{t("sales.detail.warranty")}: </span>
        {d.warranty.available && d.warranty.durationMonths ? `${t("sales.detail.months", { count: d.warranty.durationMonths })}${d.warranty.description ? ` · ${d.warranty.description}` : ""}` : t("sales.detail.noWarranty")}
      </p>
      <p className="text-muted-foreground">
        {t("sales.form.images")}: {d.images.length}
      </p>
    </div>
  );
}
