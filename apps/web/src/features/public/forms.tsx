"use client";

import { LAPTOP_BRANDS, PROBLEM_CATEGORIES, SUPPORTED_LOCALES, TIME_SLOTS } from "@lsc/constants";
import type { PublicTrackingResult } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { CalendarCheck2Icon, CheckCircle2Icon, Loader2Icon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { SchemaForm } from "@/components/app/schema-form";
import { ServiceStatusBadge } from "@/components/feedback/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { runCommand, newRequestId } from "@/lib/api/client";
import { notifyApiError } from "@/lib/feedback/notify";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { formatDateTime, formatLongDate, toBusinessDateKey } from "@/lib/utils/format";

/* --------------------------------- tracking --------------------------------- */

export function TrackForm({ compact = false, initialCode = "" }: { compact?: boolean; initialCode?: string }) {
  const { t, locale } = useI18n();
  const [code, setCode] = useState(initialCode);
  const [phone, setPhone] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PublicTrackingResult | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = S.trackServiceSchema.safeParse({ serviceCode: code, phone });
    if (!parsed.success) {
      setError(t(parsed.error.issues[0]?.path[0] === "phone" ? "validation.invalidPhone" : "track.invalidCode"));
      return;
    }
    setPending(true);
    const res = await runCommand<PublicTrackingResult>("trackService", parsed.data);
    setPending(false);
    if (res.ok) setResult(res.data);
    else {
      setResult(null);
      setError(res.error.code === "NOT_FOUND" ? t("track.notFound") : res.error.code === "RATE_LIMITED" ? t("errors.rateLimited") : t("errors.generic"));
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} noValidate className={cn("grid gap-3", compact ? "sm:grid-cols-[1fr_1fr_auto]" : "sm:grid-cols-2")} data-testid="track-form">
        <div className="grid gap-1.5">
          <Label htmlFor="track-code" className={cn(compact && "sr-only")}>{t("track.serviceId")}</Label>
          <Input id="track-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="VAR-2026-000123" autoComplete="off" className="h-11 font-mono" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="track-phone" className={cn(compact && "sr-only")}>{t("track.phone")}</Label>
          <div className="flex">
            <span className="flex h-11 items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground">+91</span>
            <Input id="track-phone" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, "").slice(0, 10))} inputMode="numeric" placeholder="98765 43210" className="h-11 rounded-l-none" />
          </div>
        </div>
        <Button type="submit" size="lg" disabled={pending} className={cn("h-11", !compact && "sm:col-span-2")}>
          {pending ? <Loader2Icon className="animate-spin" /> : <SearchIcon />} {t("track.submit")}
        </Button>
      </form>
      {error ? <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">{error}</p> : null}
      {result ? (
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm" data-testid="track-result">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-mono text-sm font-semibold">{result.serviceCode}</p>
              <p className="text-sm text-muted-foreground">{result.laptop}</p>
            </div>
            <ServiceStatusBadge status={result.status} />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{t("track.lastUpdated")}: {formatDateTime(result.lastUpdatedAt, locale)}</p>
          <Button asChild variant="link" className="mt-1 h-auto px-0"><Link href="/login">{t("track.signInForMore")}</Link></Button>
        </div>
      ) : null}
    </div>
  );
}

/* ---------------------------------- booking --------------------------------- */

interface Availability { date: string; closed: boolean; slots: { slot: string; available: number }[] }

function nextDays(n: number): string[] {
  const out: string[] = [];
  const base = new Date();
  for (let i = 0; i < n; i++) out.push(toBusinessDateKey(new Date(base.getTime() + i * 86_400_000)));
  return out;
}

export function SlotPicker({ maxDaysAhead, date, slot, onChange }: { maxDaysAhead: number; date: string; slot: string; onChange: (date: string, slot: string) => void }) {
  const { t, locale } = useI18n();
  const days = useMemo(() => nextDays(Math.max(1, Math.min(maxDaysAhead, 21))), [maxDaysAhead]);
  const [result, setResult] = useState<{ date: string; data: Availability | null } | null>(null);
  useEffect(() => {
    if (!date) return;
    let live = true;
    void runCommand<Availability>("getSlotAvailability", { date }).then((r) => {
      if (live) setResult({ date, data: r.ok ? r.data : null });
    });
    return () => { live = false; };
  }, [date]);
  const loading = !!date && result?.date !== date;
  const avail = loading ? null : (result?.data ?? null);
  const failed = !loading && !!date && result?.data === null;
  const now = new Date();
  const today = toBusinessDateKey(now);
  const nowHm = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
  return (
    <div className="min-w-0 space-y-4" data-testid="slot-picker">
      <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1">
        {days.map((d) => {
          const dt = new Date(`${d}T12:00:00+05:30`);
          const active = d === date;
          return (
            <button key={d} type="button" onClick={() => onChange(d, "")} aria-pressed={active}
              className={cn("flex w-16 shrink-0 snap-start flex-col items-center rounded-xl border px-2 py-2.5 text-center transition-all", active ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25" : "border-border bg-card hover:border-primary/50")}>
              <span className={cn("text-[11px] uppercase", active ? "text-primary-foreground/80" : "text-muted-foreground")}>{t(`weekdays.${dt.getUTCDay()}` as never)}</span>
              <span className="text-lg font-semibold leading-tight">{d.slice(8)}</span>
              <span className={cn("text-[11px]", active ? "text-primary-foreground/80" : "text-muted-foreground")}>{new Intl.DateTimeFormat(locale === "en" ? "en-IN" : `${locale}-IN`, { month: "short", timeZone: "Asia/Kolkata" }).format(dt)}</span>
            </button>
          );
        })}
      </div>
      {date ? (
        <div>
          <p className="mb-2 text-sm font-medium">{formatLongDate(`${date}T12:00:00+05:30`, locale)}</p>
          {loading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2Icon className="size-4 animate-spin" /> {t("booking.checkingSlots")}</p>
            : failed ? <p className="text-sm text-destructive">{t("booking.slotsUnavailable")}</p>
            : avail?.closed ? <p className="rounded-md bg-warning-soft px-3 py-2 text-sm text-warning-soft-foreground">{t("booking.closedDay")}</p>
            : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {(avail?.slots ?? []).map((s) => {
                  const past = date === today && s.slot <= nowHm;
                  const disabled = s.available <= 0 || past;
                  const active = s.slot === slot;
                  return (
                    <button key={s.slot} type="button" disabled={disabled} onClick={() => onChange(date, s.slot)} aria-pressed={active} data-testid={`slot-${s.slot}`}
                      className={cn("rounded-lg border px-3 py-2.5 text-sm font-medium transition-all disabled:cursor-not-allowed disabled:opacity-40", active ? "border-primary bg-primary-soft text-primary-soft-foreground ring-2 ring-primary/30" : "border-border bg-card hover:border-primary/50")}>
                      {s.slot}
                      <span className="block text-[11px] font-normal text-muted-foreground">{past ? t("booking.past") : s.available <= 0 ? t("booking.full") : t("booking.left", { count: s.available })}</span>
                    </button>
                  );
                })}
              </div>
            )}
        </div>
      ) : null}
    </div>
  );
}

export function BookingForm({ maxDaysAhead }: { maxDaysAhead: number }) {
  const { t, locale } = useI18n();
  const [requestId] = useState(newRequestId);
  // Start on today, or tomorrow once today's last slot has passed (IST).
  const [date, setDate] = useState(() => {
    const now = new Date();
    const hm = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
    const last = TIME_SLOTS[TIME_SLOTS.length - 1] ?? "23:59";
    return toBusinessDateKey(hm >= last ? new Date(now.getTime() + 86_400_000) : now);
  });
  const [slot, setSlot] = useState("");
  const [slotError, setSlotError] = useState(false);
  const [done, setDone] = useState<{ code: string; date: string; slot: string } | null>(null);

  if (done) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-card p-10 text-center shadow-sm" data-testid="booking-success">
        <span className="flex size-14 items-center justify-center rounded-full bg-success-soft text-success"><CheckCircle2Icon className="size-7" /></span>
        <h2 className="text-xl font-semibold">{t("booking.successTitle")}</h2>
        <p className="font-mono text-lg font-semibold">{done.code}</p>
        <p className="max-w-md text-sm text-muted-foreground">{t("booking.successBody", { date: formatLongDate(`${done.date}T12:00:00+05:30`, locale), slot: done.slot })}</p>
        <div className="flex gap-2"><Button asChild variant="outline"><Link href="/">{t("common.backHome")}</Link></Button><Button asChild><Link href="/login">{t("site.signIn")}</Link></Button></div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <h2 className="flex items-center gap-2 font-semibold"><CalendarCheck2Icon className="size-5 text-primary" /> {t("booking.pickSlot")}</h2>
        <SlotPicker maxDaysAhead={maxDaysAhead} date={date} slot={slot} onChange={(d, s) => { setDate(d); setSlot(s); setSlotError(false); }} />
        {slotError ? <p role="alert" className="text-sm text-destructive">{t("booking.selectSlot")}</p> : null}
      </section>
      <section className="min-w-0 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <SchemaForm
          testId="booking-form"
          schema={S.createBookingSchema}
          submitLabel={t("booking.confirm")}
          extra={{ clientRequestId: requestId, preferredDate: date, preferredSlot: slot, images: [] }}
          initial={{ preferredLocale: locale, whatsappConsent: true, termsAccepted: false }}
          beforeSubmit={() => { if (!slot) setSlotError(true); return !!slot; }}
          onSubmit={async (input) => {
            const res = await runCommand<{ code: string }>("createBooking", input);
            if (res.ok) setDone({ code: res.data.code, date, slot });
            else notifyApiError(t, res.error);
            return res.ok ? undefined : res.error.fieldErrors;
          }}
          fields={[
            { name: "name", label: t("fields.customerName"), type: "text", required: true },
            { name: "phone", label: t("fields.phone"), type: "phone", required: true },
            { name: "email", label: t("common.email"), type: "email" },
            { name: "preferredLocale", label: t("fields.language"), type: "select", options: SUPPORTED_LOCALES.map((l) => ({ value: l, label: LOCALE_NATIVE_NAMES[l] })) },
            { name: "brand", label: t("fields.brand"), type: "select", required: true, options: LAPTOP_BRANDS.map((b) => ({ value: b, label: b })) },
            { name: "model", label: t("fields.model"), type: "text", required: true },
            { name: "problemCategory", label: t("fields.problem"), type: "select", required: true, wide: true, options: PROBLEM_CATEGORIES.map((c) => ({ value: c, label: t(`categories.${c}`) })) },
            { name: "description", label: t("fields.description"), type: "textarea", required: true, wide: true },
            { name: "whatsappConsent", label: t("booking.whatsappConsent"), type: "checkbox", wide: true },
            { name: "termsAccepted", label: t("booking.terms"), type: "checkbox", wide: true },
          ]}
        />
      </section>
    </div>
  );
}

/* ---------------------------------- contact --------------------------------- */

export function ContactForm() {
  const { t } = useI18n();
  const [requestId] = useState(newRequestId);
  const [sent, setSent] = useState(false);
  if (sent) return <p className="flex items-center gap-2 rounded-xl bg-success-soft p-5 text-sm text-success-soft-foreground" data-testid="contact-success"><CheckCircle2Icon className="size-5" /> {t("contact.sent")}</p>;
  return (
    <SchemaForm
      testId="contact-form"
      schema={S.contactRequestSchema}
      submitLabel={t("contact.send")}
      extra={{ clientRequestId: requestId }}
      onSubmit={async (input) => {
        const res = await runCommand("submitContactRequest", input);
        if (res.ok) setSent(true);
        else notifyApiError(t, res.error);
        return res.ok ? undefined : res.error.fieldErrors;
      }}
      fields={[
        { name: "name", label: t("common.name"), type: "text", required: true },
        { name: "phone", label: t("fields.phone"), type: "phone", required: true },
        { name: "message", label: t("contact.message"), type: "textarea", required: true, wide: true },
      ]}
    />
  );
}
