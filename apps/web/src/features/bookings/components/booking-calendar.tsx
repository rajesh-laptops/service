"use client";

import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useMemo, useState } from "react";
import type { Booking } from "@lsc/shared-types";
import { Button } from "@/components/ui/button";
import { BOOKING_STATUS_TONE } from "@/config/status";
import { useI18n } from "@/lib/i18n/provider";
import { formatDate, formatTime, toBusinessDateKey } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

const TONE_CLASS = {
  neutral: "border-l-neutral-soft-foreground/50 bg-neutral-soft",
  info: "border-l-primary bg-primary-soft",
  success: "border-l-success bg-success-soft",
  warning: "border-l-warning bg-warning-soft",
  danger: "border-l-destructive bg-destructive-soft",
  outline: "border-l-border bg-muted",
} as const;

/** Month calendar of appointments (business timezone). Week starts Monday. */
export function BookingCalendar({
  bookings,
  onSelect,
}: {
  bookings: Booking[];
  onSelect: (b: Booking) => void;
}) {
  const { t, locale } = useI18n();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));

  const days = useMemo(
    () =>
      eachDayOfInterval({
        start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }),
        end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
      }),
    [month],
  );
  const byDay = useMemo(() => {
    const map = new Map<string, Booking[]>();
    for (const b of [...bookings].sort((a, z) => a.appointmentAt.localeCompare(z.appointmentAt))) {
      const key = toBusinessDateKey(b.appointmentAt);
      map.set(key, [...(map.get(key) ?? []), b]);
    }
    return map;
  }, [bookings]);
  const todayKey = toBusinessDateKey(new Date());
  const inMonth = bookings.some((b) => isSameMonth(new Date(b.appointmentAt), month));

  return (
    <div data-testid="booking-calendar">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <p className="text-sm font-semibold" aria-live="polite">
          {formatDate(month, locale, { day: undefined, month: "long", year: "numeric" })}
        </p>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={() => setMonth(startOfMonth(new Date()))}>
            {t("common.today")}
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("bookings.previousMonth")}
            onClick={() => setMonth((m) => subMonths(m, 1))}
          >
            <ChevronLeftIcon />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("bookings.nextMonth")}
            onClick={() => setMonth((m) => addMonths(m, 1))}
          >
            <ChevronRightIcon />
          </Button>
        </div>
      </div>
      <div className="scrollbar-thin overflow-x-auto">
        <div className="grid min-w-[720px] grid-cols-7">
          {days.slice(0, 7).map((d) => (
            <div
              key={d.toISOString()}
              className="border-b border-border px-2 py-2 text-center text-xs font-medium text-muted-foreground"
            >
              {formatDate(d, locale, {
                weekday: "short",
                day: undefined,
                month: undefined,
                year: undefined,
              })}
            </div>
          ))}
          {days.map((d) => {
            const key = toBusinessDateKey(d);
            const items = byDay.get(key) ?? [];
            const outside = !isSameMonth(d, month);
            return (
              <div
                key={key}
                className={cn(
                  "min-h-28 border-r border-b border-border p-1.5 [&:nth-child(7n)]:border-r-0",
                  outside && "bg-muted/40",
                )}
              >
                <span
                  className={cn(
                    "mb-1 inline-flex size-6 items-center justify-center rounded-full text-xs",
                    key === todayKey
                      ? "bg-primary font-semibold text-white"
                      : outside
                        ? "text-muted-foreground/60"
                        : "text-muted-foreground",
                  )}
                >
                  {d.getDate()}
                </span>
                <ul className="space-y-1">
                  {items.slice(0, 3).map((b) => (
                    <li key={b.id}>
                      <button
                        type="button"
                        onClick={() => onSelect(b)}
                        className={cn(
                          "w-full truncate rounded-[5px] border-l-2 px-1.5 py-0.5 text-left text-[11px] leading-tight hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                          TONE_CLASS[BOOKING_STATUS_TONE[b.status]],
                        )}
                        title={`${formatTime(b.appointmentAt, locale)} · ${b.customerName} · ${t(`status.booking.${b.status}`)}`}
                      >
                        <span className="font-medium tabular-nums">
                          {formatTime(b.appointmentAt, locale)}
                        </span>{" "}
                        {b.customerName}
                      </button>
                    </li>
                  ))}
                  {items.length > 3 ? (
                    <li className="px-1.5 text-[11px] text-muted-foreground">
                      {t("bookings.moreCount", { count: items.length - 3 })}
                    </li>
                  ) : null}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
      {!inMonth ? (
        <p className="px-4 py-3 text-center text-[13px] text-muted-foreground">
          {t("bookings.calendarEmpty")}
        </p>
      ) : null}
    </div>
  );
}
