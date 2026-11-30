import { DEFAULT_TIMEZONE } from "@lsc/constants";

/** YYYY-MM-DD in Asia/Kolkata. */
export function businessDateKey(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Minutes since midnight in Asia/Kolkata. */
export function businessMinuteOfDay(d: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: DEFAULT_TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

export function businessYear(d: Date = new Date()): number {
  return Number(businessDateKey(d).slice(0, 4));
}

/** Instant for HH:MM on a business date (IST is UTC+05:30, no DST). */
export function istInstant(dateKey: string, hhmm: string): Date {
  return new Date(`${dateKey}T${hhmm}:00+05:30`);
}

export function addDaysKey(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T12:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + days);
  return businessDateKey(d);
}
