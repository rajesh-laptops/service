"use client";

import type { TimelineEvent } from "@lsc/shared-types";
import { CircleDotIcon, EyeOffIcon } from "lucide-react";
import { AttachmentGallery } from "@/components/app/attachment-gallery";
import { EmptyState } from "@/components/feedback/empty-state";
import { ServiceStatusBadge } from "@/components/feedback/status-badge";
import { useI18n } from "@/lib/i18n/provider";
import { formatDateTime } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

/** Chronological, permanent service timeline. Internal events are marked and hidden from customers by rules. */
export function Timeline({ events }: { events: (TimelineEvent & { id: string })[] }) {
  const { t, locale } = useI18n();
  if (!events.length) return <EmptyState size="compact" icon={CircleDotIcon} title={t("timeline.empty")} />;
  return (
    <ol className="relative space-y-4" data-testid="timeline">
      {events.map((e, i) => {
        const isLatest = i === 0;
        return (
          <li key={e.id} className="relative flex gap-3.5">
            {i < events.length - 1 ? (
              <span aria-hidden="true" className="absolute top-6 bottom-[-18px] left-[7px] w-px bg-border" />
            ) : null}
            <span
              className={cn(
                "relative mt-1.5 size-[15px] shrink-0 rounded-full border-2 border-card",
                isLatest
                  ? "bg-brand-accent ring-4 ring-brand-accent/15"
                  : e.toStatus
                    ? "bg-primary"
                    : "bg-muted-foreground/50",
              )}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {e.toStatus ? (
                  <ServiceStatusBadge status={e.toStatus} />
                ) : (
                  <span className="text-[13px] font-medium">{t(`timeline.types.${e.type}`)}</span>
                )}
                {e.visibility === "internal" ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <EyeOffIcon className="size-3" /> {t("timeline.internal")}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-[13px] whitespace-pre-line">{e.message}</p>
              {e.attachments?.length ? <AttachmentGallery items={e.attachments} /> : null}
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                {e.actor?.name} · {e.at ? formatDateTime(e.at.toDate(), locale) : "…"}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
