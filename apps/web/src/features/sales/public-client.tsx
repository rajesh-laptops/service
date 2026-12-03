"use client";

import { CONTACT_METHODS, PRODUCT_BRANDS, PRODUCT_CONDITIONS, type ContactMethod, type ProductEventType } from "@lsc/constants";
import { submitProductEnquirySchema, toFieldErrors } from "@lsc/validation";
import { CheckCircle2Icon, ChevronLeftIcon, ChevronRightIcon, Loader2Icon, MessageCircleIcon, PhoneIcon, SearchIcon, SlidersHorizontalIcon, LaptopIcon } from "lucide-react";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, inputClassName } from "@/components/ui/input";
import { telHref, waHref } from "@/config/business";
import { newRequestId, runCommand } from "@/lib/api/client";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

/* ---------------------------------- events ---------------------------------- */

const VISITOR_KEY = "lsc.visitor";

function visitorId(): string | null {
  try {
    let v = localStorage.getItem(VISITOR_KEY);
    if (!v || !/^[A-Za-z0-9_-]{16,64}$/.test(v)) {
      v = newRequestId().slice(0, 32);
      localStorage.setItem(VISITOR_KEY, v);
    }
    return v;
  } catch {
    return null; // storage blocked: do not count (never guess)
  }
}

/** Fire-and-forget analytics event. The server deduplicates per visitor/product/type/day. */
export function trackProductEvent(productId: string, type: ProductEventType) {
  const vid = visitorId();
  if (!vid) return;
  void fetch("/api/commands/recordProductEvent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productId, type, visitorId: vid }),
    keepalive: true,
    credentials: "same-origin",
  }).catch(() => undefined);
}

export function ViewTracker({ productId }: { productId: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    trackProductEvent(productId, "view");
  }, [productId]);
  return null;
}

/* ------------------------------ contact buttons ----------------------------- */

export function ContactDealerButtons({ productId, title, phone, size = "default", className }: { productId: string; title: string; phone: string; size?: "default" | "sm" | "lg"; className?: string }) {
  const { t } = useI18n();
  if (!phone) return null;
  return (
    <div className={cn("grid grid-cols-2 gap-2", className)}>
      <Button asChild variant="accent" size={size}>
        <a href={waHref(phone, t("sales.public.waMessage", { title }))} target="_blank" rel="noreferrer" onClick={() => trackProductEvent(productId, "whatsapp_click")}>
          <MessageCircleIcon /> {t("sales.public.whatsapp")}
        </a>
      </Button>
      <Button asChild variant="outline" size={size}>
        <a href={telHref(phone)} onClick={() => trackProductEvent(productId, "call_click")}>
          <PhoneIcon /> {t("sales.public.call")}
        </a>
      </Button>
    </div>
  );
}

/* --------------------------------- gallery ---------------------------------- */

export function ProductGallery({ images, title }: { images: string[]; title: string }) {
  const { t } = useI18n();
  const [i, setI] = useState(0);
  const touch = useRef<number | null>(null);
  const count = images.length;
  const go = (d: number) => setI((x) => (x + d + count) % count);

  if (!count) {
    return (
      <div className="flex aspect-[4/3] items-center justify-center rounded-2xl border border-border bg-muted text-muted-foreground" role="img" aria-label={t("sales.public.noPhoto")}>
        <LaptopIcon className="size-12" aria-hidden />
      </div>
    );
  }
  return (
    <div className="space-y-3" aria-roledescription="carousel" aria-label={title}>
      <div
        className="group relative aspect-[4/3] overflow-hidden rounded-2xl border border-border bg-muted"
        onTouchStart={(e) => (touch.current = e.touches[0]?.clientX ?? null)}
        onTouchEnd={(e) => {
          const start = touch.current;
          const end = e.changedTouches[0]?.clientX;
          if (start !== null && end !== undefined && Math.abs(end - start) > 40) go(end < start ? 1 : -1);
          touch.current = null;
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") go(1);
          if (e.key === "ArrowLeft") go(-1);
        }}
        tabIndex={0}
      >
        {images.map((src, idx) => (
          <Image
            key={src}
            src={src}
            alt={`${title} — ${t("sales.public.photoOf", { index: idx + 1, count })}`}
            fill
            sizes="(min-width: 1024px) 560px, 100vw"
            priority={idx === 0}
            className={cn("object-contain transition-opacity duration-300 motion-reduce:transition-none", idx === i ? "opacity-100" : "pointer-events-none opacity-0")}
            aria-hidden={idx !== i}
          />
        ))}
        {count > 1 ? (
          <>
            <Button type="button" size="icon" variant="outline" className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-card/90 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100" onClick={() => go(-1)} aria-label={t("sales.public.prev")}>
              <ChevronLeftIcon />
            </Button>
            <Button type="button" size="icon" variant="outline" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-card/90 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100" onClick={() => go(1)} aria-label={t("sales.public.next")}>
              <ChevronRightIcon />
            </Button>
            <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white" aria-live="polite">
              {i + 1} / {count}
            </span>
          </>
        ) : null}
      </div>
      {count > 1 ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {images.map((src, idx) => (
            <button key={src} type="button" onClick={() => setI(idx)} aria-label={t("sales.public.photoOf", { index: idx + 1, count })} aria-current={idx === i} className={cn("relative size-16 shrink-0 overflow-hidden rounded-lg border-2 bg-muted transition-colors sm:size-20", idx === i ? "border-primary" : "border-transparent hover:border-border")}>
              <Image src={src} alt="" fill sizes="80px" className="object-cover" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------- enquiry form ------------------------------- */

export function EnquiryForm({ productId }: { productId: string }) {
  const { t } = useI18n();
  const uid = useId();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState(() => t("sales.enquiryForm.messageDefault"));
  const [preferred, setPreferred] = useState<ContactMethod>("whatsapp");
  const [website, setWebsite] = useState("");
  const [requestId, setRequestId] = useState(newRequestId);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");

  const err = (k: string) => {
    const m = errors[k]?.[0];
    return m ? (m.startsWith("validation.") ? t(m as TranslationKey) : m) : null;
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (state === "sending") return;
    const input = { productId, customerName: name, customerPhone: phone, message, preferredContactMethod: preferred, website, clientRequestId: requestId };
    const parsed = submitProductEnquirySchema.safeParse(input);
    if (!parsed.success) {
      setErrors(toFieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setServerError(null);
    setState("sending");
    const res = await runCommand("submitProductEnquiry", input);
    if (res.ok) {
      setState("done");
      return;
    }
    setState("idle");
    setErrors(res.error.fieldErrors ?? {});
    setServerError(res.error.message);
  };

  if (state === "done") {
    return (
      <div className="animate-in fade-in-0 zoom-in-95 flex flex-col items-center gap-3 rounded-xl border border-success/40 bg-success/5 p-6 text-center duration-300 motion-reduce:animate-none" role="status">
        <CheckCircle2Icon className="size-10 text-success" aria-hidden />
        <p className="font-medium">{t("sales.enquiryForm.success")}</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setState("idle");
            setRequestId(newRequestId());
          }}
        >
          {t("sales.enquiryForm.another")}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3" aria-describedby={`${uid}-desc`}>
      <p id={`${uid}-desc`} className="text-sm text-muted-foreground">
        {t("sales.enquiryForm.description")}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-name`} className="text-sm font-medium">
            {t("sales.enquiryForm.name")}
          </label>
          <Input id={`${uid}-name`} autoComplete="name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} aria-invalid={!!err("customerName") || undefined} />
          {err("customerName") ? <p className="text-xs text-destructive">{err("customerName")}</p> : null}
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-phone`} className="text-sm font-medium">
            {t("sales.enquiryForm.phone")}
          </label>
          <Input id={`${uid}-phone`} type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={!!err("customerPhone") || undefined} />
          {err("customerPhone") ? <p className="text-xs text-destructive">{err("customerPhone")}</p> : null}
        </div>
      </div>
      <div className="space-y-1.5">
        <label htmlFor={`${uid}-msg`} className="text-sm font-medium">
          {t("sales.enquiryForm.message")}
        </label>
        <Textarea id={`${uid}-msg`} rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} aria-invalid={!!err("message") || undefined} />
        {err("message") ? <p className="text-xs text-destructive">{err("message")}</p> : null}
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">{t("sales.enquiryForm.preferred")}</legend>
        <div className="flex flex-wrap gap-2">
          {CONTACT_METHODS.map((m) => (
            <label key={m} className={cn("flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", preferred === m ? "border-primary bg-primary-soft text-primary-soft-foreground" : "border-border hover:bg-accent")}>
              <input type="radio" name={`${uid}-pref`} value={m} checked={preferred === m} onChange={() => setPreferred(m)} className="sr-only" />
              {m === "whatsapp" ? <MessageCircleIcon className="size-4" aria-hidden /> : <PhoneIcon className="size-4" aria-hidden />}
              {t(`sales.contactMethod.${m}` as TranslationKey)}
            </label>
          ))}
        </div>
      </fieldset>
      {/* Honeypot for bots: hidden from people and assistive technology. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </label>
      </div>
      {serverError ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {serverError}
        </p>
      ) : null}
      <Button type="submit" className="w-full sm:w-auto" disabled={state === "sending"}>
        {state === "sending" ? <Loader2Icon className="animate-spin" /> : null} {state === "sending" ? t("sales.enquiryForm.sending") : t("sales.enquiryForm.submit")}
      </Button>
    </form>
  );
}

/* --------------------------------- filters ---------------------------------- */

const RAM_OPTIONS = [4, 8, 16, 32];
const STORAGE_OPTIONS = [128, 256, 512, 1024];

/**
 * Catalogue filters. A plain GET form (works without JavaScript); with JavaScript it navigates
 * client-side, debounces typing in the search box and applies sort changes immediately.
 */
export function CatalogueFilters({ basePath, total }: { basePath: string; total: number }) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(params.get("q") ?? "");
  const first = useRef(true);

  const navigate = () => {
    const form = formRef.current;
    if (!form) return;
    const data = new FormData(form);
    const next = new URLSearchParams();
    for (const [k, v] of data.entries()) if (typeof v === "string" && v.trim()) next.set(k, v.trim());
    const qs = next.toString();
    router.push(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
  };

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const h = setTimeout(navigate, 400);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const sel = (name: string, label: string, options: { value: string; label: string }[], anyLabel: string) => (
    <div className="space-y-1.5">
      <label htmlFor={`f-${name}`} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <select id={`f-${name}`} name={name} defaultValue={params.get(name) ?? ""} className={inputClassName} onChange={navigate}>
        <option value="">{anyLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <form
      ref={formRef}
      method="get"
      action={basePath}
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        navigate();
        setOpen(false);
      }}
      className="space-y-3"
    >
      <div className="flex gap-2">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("sales.public.searchPlaceholder")} aria-label={t("sales.public.search")} className="h-11 pl-9" />
        </div>
        <Button type="button" variant="outline" className="h-11 lg:hidden" aria-expanded={open} aria-controls="catalogue-filters" onClick={() => setOpen((o) => !o)}>
          <SlidersHorizontalIcon /> {t("sales.public.filters")}
        </Button>
        <select name="sort" aria-label={t("sales.public.sortLabel")} defaultValue={params.get("sort") ?? ""} className={cn(inputClassName, "hidden h-11 w-48 sm:block")} onChange={navigate}>
          <option value="">{t("sales.public.sortLabel")}</option>
          {(["latest", "price_asc", "price_desc", "relevant"] as const).map((s) => (
            <option key={s} value={s}>
              {t(`sales.public.sort.${s}` as TranslationKey)}
            </option>
          ))}
        </select>
      </div>
      <div id="catalogue-filters" className={cn("grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7", open ? "animate-in fade-in-0 slide-in-from-top-2 duration-200 motion-reduce:animate-none" : "hidden lg:grid")}>
        {sel("brand", t("sales.form.brand"), PRODUCT_BRANDS.map((b) => ({ value: b, label: t(`sales.brand.${b}` as TranslationKey) })), t("sales.public.anyBrand"))}
        {sel("condition", t("sales.form.condition"), PRODUCT_CONDITIONS.map((c) => ({ value: c, label: t(`sales.condition.${c}` as TranslationKey) })), t("sales.public.anyCondition"))}
        {sel("ram", t("sales.public.minRam"), RAM_OPTIONS.map((r) => ({ value: String(r), label: `${r} GB+` })), t("sales.public.any"))}
        {sel("storage", t("sales.public.minStorage"), STORAGE_OPTIONS.map((s) => ({ value: String(s), label: s >= 1024 ? `${s / 1024} TB+` : `${s} GB+` })), t("sales.public.any"))}
        <div className="space-y-1.5">
          <label htmlFor="f-cpu" className="text-xs font-medium text-muted-foreground">
            {t("sales.public.processor")}
          </label>
          <Input id="f-cpu" name="cpu" defaultValue={params.get("cpu") ?? ""} placeholder={t("sales.public.processorPlaceholder")} maxLength={40} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="f-min" className="text-xs font-medium text-muted-foreground">
            {t("sales.public.minPrice")}
          </label>
          <Input id="f-min" name="min" type="number" inputMode="numeric" min="0" defaultValue={params.get("min") ?? ""} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="f-max" className="text-xs font-medium text-muted-foreground">
            {t("sales.public.maxPrice")}
          </label>
          <Input id="f-max" name="max" type="number" inputMode="numeric" min="0" defaultValue={params.get("max") ?? ""} />
        </div>
        <div className="space-y-1.5 sm:hidden">
          <label htmlFor="f-sort" className="text-xs font-medium text-muted-foreground">
            {t("sales.public.sortLabel")}
          </label>
          <select id="f-sort" aria-label={t("sales.public.sortLabel")} defaultValue={params.get("sort") ?? ""} className={inputClassName} onChange={(e) => {
            const desktop = formRef.current?.elements.namedItem("sort") as HTMLSelectElement | null;
            if (desktop) desktop.value = e.target.value;
            navigate();
          }}>
            <option value="">{t("sales.public.sort.latest")}</option>
            {(["price_asc", "price_desc", "relevant"] as const).map((s) => (
              <option key={s} value={s}>
                {t(`sales.public.sort.${s}` as TranslationKey)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4 xl:col-span-7">
          <Button type="submit">{t("sales.public.apply")}</Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              for (const el of Array.from(formRef.current?.elements ?? [])) {
                if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) el.value = "";
              }
              setQ("");
              router.push(basePath, { scroll: false });
            }}
          >
            {t("sales.public.clear")}
          </Button>
          <p className="ml-auto text-sm text-muted-foreground" aria-live="polite">
            {t("sales.public.results", { count: total })}
          </p>
        </div>
      </div>
    </form>
  );
}
