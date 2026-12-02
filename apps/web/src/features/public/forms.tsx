"use client";

import { LAPTOP_BRANDS, PROBLEM_CATEGORIES, SERVICE_TYPES, SUPPORTED_LOCALES, TIME_SLOTS } from "@lsc/constants";
import * as S from "@lsc/validation";
import { CalendarCheck2Icon, CheckCircle2Icon, CheckIcon, CopyIcon, Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { SchemaForm } from "@/components/app/schema-form";
import { Button } from "@/components/ui/button";
import { runCommand, newRequestId } from "@/lib/api/client";
import { notifyApiError } from "@/lib/feedback/notify";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { formatLongDate, toBusinessDateKey } from "@/lib/utils/format";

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
              className={cn("flex w-16 shrink-0 snap-start flex-col items-center rounded-xl border px-2 py-2.5 text-center transition-all duration-150 active:scale-[0.98]", active ? "border-brand-accent bg-brand-accent text-brand-accent-foreground shadow-sm" : "border-border bg-card hover:border-brand-accent/50")}>
              <span className={cn("text-[11px] uppercase", active ? "text-brand-accent-foreground/85" : "text-muted-foreground")}>{t(`weekdays.${dt.getUTCDay()}` as never)}</span>
              <span className="text-lg font-semibold leading-tight tabular-nums">{d.slice(8)}</span>
              <span className={cn("text-[11px]", active ? "text-brand-accent-foreground/85" : "text-muted-foreground")}>{new Intl.DateTimeFormat(locale === "en" ? "en-IN" : `${locale}-IN`, { month: "short", timeZone: "Asia/Kolkata" }).format(dt)}</span>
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
                      className={cn("rounded-lg border px-3 py-2.5 text-sm font-medium tabular-nums transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40", active ? "border-brand-accent bg-brand-accent-soft text-brand-accent-soft-foreground ring-2 ring-brand-accent/25" : "border-border bg-card hover:border-brand-accent/50")}>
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

export function BookingForm({
  maxDaysAhead,
  initialCategory,
  initialBrand,
}: {
  maxDaysAhead: number;
  initialCategory?: string;
  initialBrand?: string;
}) {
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
  const [copied, setCopied] = useState(false);
  const [done, setDone] = useState<{ code: string; repairId: string; date: string; slot: string } | null>(null);
  const validCategory = PROBLEM_CATEGORIES.find((c) => c === initialCategory);
  const validBrand = LAPTOP_BRANDS.find((b) => b.toLowerCase() === (initialBrand ?? "").toLowerCase());

  const copyRepairId = async () => {
    if (!done) return;
    try {
      await navigator.clipboard.writeText(done.repairId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard unavailable in restricted browser context; user can copy manually.
    }
  };

  if (done) {
    return (
      <div className="animate-tab-enter flex flex-col items-center gap-5 rounded-2xl border border-border bg-card p-7 text-center shadow-sm sm:p-10" data-testid="booking-success">
        <span className="flex size-14 items-center justify-center rounded-full bg-success-soft text-success"><CheckCircle2Icon className="size-7" /></span>
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight">{t("booking.successTitle")}</h2>
          <p className="max-w-md text-sm text-muted-foreground">{t("booking.successBody", { date: formatLongDate(`${done.date}T12:00:00+05:30`, locale), slot: done.slot })}</p>
        </div>
        <div className="w-full max-w-md rounded-xl border border-brand-accent/35 bg-brand-accent-soft/50 p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{t("booking.yourRepairId")}</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tracking-wider text-foreground select-all" data-testid="booking-repair-id">{done.repairId}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t("booking.bookingRef")}: <span className="font-mono">{done.code}</span></p>
          <Button type="button" size="sm" variant="outline" className="mt-3.5" onClick={() => void copyRepairId()} data-testid="copy-repair-id">
            {copied ? <CheckIcon className="size-3.5 text-success" /> : <CopyIcon className="size-3.5" />}
            {copied ? t("booking.copiedRepairId") : t("booking.copyRepairId")}
          </Button>
        </div>
        <p className="max-w-md text-xs leading-relaxed text-muted-foreground">{t("booking.saveRepairIdNote")}</p>
        <div className="flex flex-wrap justify-center gap-2.5 pt-1">
          <Button asChild variant="outline"><Link href="/">{t("common.backHome")}</Link></Button>
          <Button asChild variant="accent" data-testid="track-your-repair">
            <Link href={`/track?id=${encodeURIComponent(done.repairId)}`}>{t("booking.trackYourRepair")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-5 shadow-xs sm:p-6">
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground"><CalendarCheck2Icon className="size-5 text-brand-accent" /> {t("booking.pickSlot")}</h2>
        <SlotPicker maxDaysAhead={maxDaysAhead} date={date} slot={slot} onChange={(d, s) => { setDate(d); setSlot(s); setSlotError(false); }} />
        {date && slot ? (
          <p className="rounded-lg border border-primary/20 bg-primary/5 px-3.5 py-2 text-xs font-medium text-foreground tabular-nums" data-testid="selected-slot-summary">
            {t("booking.selectedSlotSummary", { date: formatLongDate(`${date}T12:00:00+05:30`, locale), slot })}
          </p>
        ) : null}
        {slotError ? <p role="alert" className="animate-tab-enter text-sm font-medium text-destructive">{t("booking.selectSlot")}</p> : null}
      </section>
      <section className="min-w-0 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <SchemaForm
          testId="booking-form"
          schema={S.createBookingSchema}
          submitLabel={t("booking.confirm")}
          extra={{ clientRequestId: requestId, preferredDate: date, preferredSlot: slot, images: [] }}
          initial={{
            preferredLocale: locale,
            serviceType: "drop_off",
            whatsappConsent: true,
            termsAccepted: false,
            ...(validCategory ? { problemCategory: validCategory } : {}),
            ...(validBrand ? { brand: validBrand } : {}),
          }}
          beforeSubmit={() => { if (!slot) setSlotError(true); return !!slot; }}
          onSubmit={async (input) => {
            const res = await runCommand<{ code: string; repairId: string | null }>("createBooking", input);
            if (res.ok && res.data.repairId) {
              setDone({ code: res.data.code, repairId: res.data.repairId, date, slot });
              return undefined;
            }
            if (!res.ok) notifyApiError(t, res.error);
            else notifyApiError(t, { code: "INTERNAL", message: "Booking could not be confirmed." });
            return res.ok ? undefined : res.error.fieldErrors;
          }}
          fields={[
            { name: "name", label: t("fields.customerName"), type: "text", required: true },
            { name: "phone", label: t("fields.phone"), type: "phone", required: true },
            { name: "email", label: t("booking.emailOptional"), type: "email" },
            { name: "serviceType", label: t("booking.serviceType"), type: "select", options: SERVICE_TYPES.map((st) => ({ value: st, label: t(`booking.serviceTypes.${st}` as never) })) },
            { name: "preferredLocale", label: t("fields.language"), type: "select", options: SUPPORTED_LOCALES.map((l) => ({ value: l, label: LOCALE_NATIVE_NAMES[l] })) },
            { name: "brand", label: t("fields.brand"), type: "select", required: true, options: LAPTOP_BRANDS.map((b) => ({ value: b, label: b })) },
            { name: "model", label: t("fields.model"), type: "text", required: true },
            { name: "serialNumber", label: t("booking.serialNumberOptional"), type: "text" },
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
