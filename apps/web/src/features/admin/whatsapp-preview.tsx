"use client";

import type { Locale, NotificationEvent } from "@lsc/constants";
import { DEFAULT_TEMPLATES, sampleValueFor } from "@lsc/server/whatsapp/defaults";
import type { NotificationJobDoc } from "@lsc/shared-types";
import { CheckCheckIcon, ClockIcon, EyeIcon, InboxIcon, SendIcon, XCircleIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { StatCard } from "@/components/dashboard/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { LiveState } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { formatDateTime, formatPhone } from "@/lib/utils/format";

type Job = NotificationJobDoc & { id: string };

/** Fills {{1}}..{{n}} with the job's variables in the template's order (or sample values). */
export function renderTemplate(event: NotificationEvent, locale: Locale, values: Record<string, string> | null): string | null {
  const tpl = DEFAULT_TEMPLATES.find((x) => x.event === event);
  if (!tpl) return null;
  const body = tpl.body[locale] ?? tpl.body.en;
  return body.replace(/\{\{(\d+)\}\}/g, (_, n: string) => {
    const key = tpl.variables[Number(n) - 1] ?? "";
    return (values ? values[key] : undefined) || sampleValueFor(key);
  });
}

const STATUS_TONE: Record<string, string> = {
  SENT: "text-sky-500",
  FAILED: "text-destructive",
  SKIPPED: "text-muted-foreground",
  PENDING: "text-muted-foreground",
  PROCESSING: "text-muted-foreground",
};

/**
 * Real-time WhatsApp preview: every message the system has queued, shown exactly as the customer
 * will see it. Works before Meta is connected — queued messages wait and go out once it is.
 */
export function WhatsAppLivePreview({ jobs, connected }: { jobs: LiveState<Job[]>; connected: boolean }) {
  const { t, locale } = useI18n();
  const list = useMemo(() => jobs.data ?? [], [jobs.data]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sampleEvent, setSampleEvent] = useState<NotificationEvent>(DEFAULT_TEMPLATES[0]!.event);
  const selected = list.find((j) => j.id === selectedId) ?? list[0] ?? null;
  const by = (...s: string[]) => list.filter((j) => s.includes(j.status)).length;
  const loading = jobs.status === "loading";
  const preview = selected
    ? renderTemplate(selected.event, selected.locale, selected.variables)
    : renderTemplate(sampleEvent, locale as Locale, null);

  return (
    <section className="space-y-4" data-testid="whatsapp-live-preview">
      <div className="stagger-children grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("whatsapp.preview.queued")} value={loading ? "…" : by("PENDING", "PROCESSING")} icon={ClockIcon} tone="amber" hint={connected ? t("whatsapp.preview.sendingNow") : t("whatsapp.preview.waiting")} />
        <StatCard label={t("whatsapp.preview.sent")} value={loading ? "…" : by("SENT")} icon={SendIcon} tone="green" />
        <StatCard label={t("whatsapp.preview.failed")} value={loading ? "…" : by("FAILED")} icon={XCircleIcon} tone="purple" />
        <StatCard label={t("whatsapp.preview.total")} value={loading ? "…" : list.length} icon={InboxIcon} tone="blue" hint={t("whatsapp.preview.last200")} />
      </div>
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2"><span className="live-dot" aria-hidden="true" /> {t("whatsapp.preview.title")}</CardTitle>
            <CardDescription>{connected ? t("whatsapp.preview.hintConnected") : t("whatsapp.preview.hintOffline")}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0">
            {list.length === 0 ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">{t("whatsapp.preview.empty")}</p>
                <label className="block text-xs font-medium text-muted-foreground" htmlFor="wa-sample">{t("whatsapp.preview.sampleLabel")}</label>
                <select id="wa-sample" className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm" value={sampleEvent} onChange={(e) => setSampleEvent(e.target.value as NotificationEvent)}>
                  {DEFAULT_TEMPLATES.map((x) => <option key={x.event} value={x.event}>{t(`events.${x.event}` as never)}</option>)}
                </select>
              </div>
            ) : (
              <ul className="stagger-children max-h-[420px] divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {list.slice(0, 50).map((j) => (
                  <li key={j.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(j.id)}
                      className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors hover:bg-muted/40", selected?.id === j.id && "bg-primary-soft/60")}
                    >
                      <EyeIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{t(`events.${j.event}` as never)}</span>
                        <span className="block truncate text-xs text-muted-foreground">{j.recipientPhone ? formatPhone(j.recipientPhone) : "—"} · {j.createdAt ? formatDateTime(j.createdAt.toDate(), locale) : ""}</span>
                      </span>
                      <span className={cn("text-xs font-medium", STATUS_TONE[j.status])}>{t(`status.job.${j.status}` as never)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {/* Phone mock-up of the customer's WhatsApp chat. */}
          <div className="mx-auto w-full max-w-[340px] rounded-[2rem] border-[6px] border-navy/90 bg-[#efeae2] shadow-xl dark:bg-[#0b141a]" aria-label={t("whatsapp.preview.phone")}>
            <div className="flex items-center gap-2 rounded-t-[1.5rem] bg-[#075e54] px-4 py-3 text-white">
              <span className="flex size-8 items-center justify-center rounded-full bg-white/20 text-xs font-semibold">RL</span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">Rajesh Laptop Repairs</span>
                <span className="block text-[11px] text-white/80">{t("whatsapp.preview.business")}</span>
              </span>
            </div>
            <div className="min-h-[300px] space-y-2 p-3">
              {preview ? (
                <div key={selected?.id ?? sampleEvent} className="animate-card-enter ml-auto max-w-[92%] rounded-lg rounded-tr-none bg-[#d9fdd3] px-3 py-2 text-[13px] leading-snug whitespace-pre-wrap text-[#111b21] shadow-sm dark:bg-[#005c4b] dark:text-white">
                  {preview}
                  <span className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#667781] dark:text-white/70">
                    {selected?.createdAt ? formatDateTime(selected.createdAt.toDate(), locale) : t("whatsapp.preview.sample")}
                    {selected ? <CheckCheckIcon className={cn("size-3.5", STATUS_TONE[selected.status])} aria-hidden="true" /> : null}
                  </span>
                </div>
              ) : null}
              {selected?.lastError ? <p className="rounded-md bg-background/80 px-2 py-1 text-[11px] text-muted-foreground">{selected.lastError}</p> : null}
            </div>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
