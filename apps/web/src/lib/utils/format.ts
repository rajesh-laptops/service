import { DEFAULT_CURRENCY, DEFAULT_TIMEZONE, type Locale } from "@lsc/constants";
import { formatDistanceStrict } from "date-fns";
import { enIN, hi, te } from "date-fns/locale";

/**
 * All dates are displayed in the business timezone (Asia/Kolkata) regardless of the
 * viewer's device timezone, so staff, dealers and customers always see the same times.
 */
const INTL_LOCALE: Record<Locale, string> = { en: "en-IN", te: "te-IN", hi: "hi-IN" };

export function intlLocale(locale: Locale): string {
  return INTL_LOCALE[locale];
}

type DateInput = Date | string | number;

function toDate(value: DateInput): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new RangeError(`Invalid date: ${String(value)}`);
  return date;
}

export function formatDate(
  value: DateInput,
  locale: Locale = "en",
  opts?: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: DEFAULT_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...opts,
  }).format(toDate(value));
}

export function formatTime(value: DateInput, locale: Locale = "en"): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: DEFAULT_TIMEZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(toDate(value));
}

export function formatDateTime(value: DateInput, locale: Locale = "en"): string {
  return `${formatDate(value, locale)}, ${formatTime(value, locale)}`;
}

export function formatLongDate(value: DateInput, locale: Locale = "en"): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: DEFAULT_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(toDate(value));
}

/** Format integer paise as INR, e.g. 123456 → ₹1,234.56 (Indian digit grouping). */
export function formatCurrency(
  paise: number,
  locale: Locale = "en",
  opts?: { compact?: boolean },
): string {
  return new Intl.NumberFormat(intlLocale(locale), {
    style: "currency",
    currency: DEFAULT_CURRENCY,
    notation: opts?.compact ? "compact" : "standard",
    maximumFractionDigits: opts?.compact ? 1 : 2,
    minimumFractionDigits: opts?.compact ? 0 : 2,
  }).format(paise / 100);
}

export function formatNumber(value: number, locale: Locale = "en"): string {
  return new Intl.NumberFormat(intlLocale(locale)).format(value);
}

const HOUR_FMT_IST = new Intl.DateTimeFormat("en-GB", {
  timeZone: DEFAULT_TIMEZONE,
  hour: "2-digit",
  hourCycle: "h23",
});

const HHMM_FMT_IST = new Intl.DateTimeFormat("en-GB", {
  timeZone: DEFAULT_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const TIME12_FMT_IST = new Intl.DateTimeFormat("en-IN", {
  timeZone: DEFAULT_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const DATE_KEY_FMT_IST = new Intl.DateTimeFormat("en-CA", {
  timeZone: DEFAULT_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Hour (0-23) of the given instant in Asia/Kolkata. */
export function hourInBusinessTimezone(value: DateInput = new Date()): number {
  return Number(HOUR_FMT_IST.format(toDate(value))) % 24;
}

/** Minutes since midnight (0–1439) in Asia/Kolkata. */
/** Minutes since midnight in IST. Pass a date explicitly: with no argument it means "now". */
export function istMinuteOfDay(value: DateInput = new Date()): number {
  const parts = HHMM_FMT_IST.formatToParts(toDate(value));
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

/** 24-hour HH:MM (00:00–23:59) in Asia/Kolkata for `<input type="time">`. */
export function formatIstHHMM(value: DateInput | { toDate(): Date } | null | undefined): string | undefined {
  if (!value) return undefined;
  const d = typeof value === "object" && "toDate" in value ? value.toDate() : toDate(value);
  return HHMM_FMT_IST.format(d);
}

/** 12-hour IST clock string (e.g. "10:05 am") or "—". */
export function formatIstTime(value: DateInput | { toDate(): Date } | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "object" && "toDate" in value ? value.toDate() : toDate(value);
  return TIME12_FMT_IST.format(d);
}

/** Human-readable worked duration, e.g. 495 -> "8h 15m". */
export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  return `${Math.floor(safe / 60)}h ${String(safe % 60).padStart(2, "0")}m`;
}

export type GreetingKey =
  "dashboard.greeting.morning" | "dashboard.greeting.afternoon" | "dashboard.greeting.evening";

export function greetingKeyFor(hour: number): GreetingKey {
  if (hour >= 5 && hour < 12) return "dashboard.greeting.morning";
  if (hour >= 12 && hour < 17) return "dashboard.greeting.afternoon";
  return "dashboard.greeting.evening";
}

/** Display an E.164 Indian number as +91 98765 43210. Returns "—" when empty/missing. */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "—";
  const trimmed = e164.trim();
  if (!trimmed) return "—";
  const digits = trimmed.replace(/\D/g, "").slice(-10);
  if (digits.length !== 10) return trimmed;
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** YYYY-MM-DD for the given instant in Asia/Kolkata (used by date filters). */
export function toBusinessDateKey(value: DateInput): string {
  return DATE_KEY_FMT_IST.format(toDate(value));
}

const DATE_FNS_LOCALES = { en: enIN, te, hi } as const;

/** "5 minutes ago" in the active language. */
export function formatRelative(
  value: DateInput,
  locale: Locale = "en",
  now: Date = new Date(),
): string {
  return formatDistanceStrict(toDate(value), now, {
    addSuffix: true,
    locale: DATE_FNS_LOCALES[locale],
  });
}

/** "12 Dec 2026" or "12 – 14 Dec 2026" for leave ranges given as YYYY-MM-DD (IST business dates). */
export function formatDateRange(from: string, to: string, locale = "en-IN"): string {
  const d = (k: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...o, timeZone: "UTC" }).format(new Date(`${k}T00:00:00Z`));
  const full: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
  if (!from || !to || from === to) return d(from || to, full);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${d(from, { day: "numeric" })} – ${d(to, full)}`;
  return `${d(from, { day: "numeric", month: "short" })} – ${d(to, full)}`;
}
