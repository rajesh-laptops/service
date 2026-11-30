"use client";

import { CheckCircle2Icon, MessageCircleIcon, RotateCwIcon, XCircleIcon } from "lucide-react";
import Link from "next/link";
import type { WhatsAppConnectionStatus } from "@lsc/shared-types";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { StatusBadge } from "@/components/feedback/status-badge";
import { Button } from "@/components/ui/button";
import { CONNECTION_STATE_TONE } from "@/config/status";
import type { AsyncResource } from "@/lib/data/use-async-resource";
import { useI18n } from "@/lib/i18n/provider";
import { formatTime } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

export function ConnectionStateBadge({ state }: { state: WhatsAppConnectionStatus["state"] }) {
  const { t } = useI18n();
  return (
    <StatusBadge tone={CONNECTION_STATE_TONE[state]} label={t(`status.connection.${state}`)} />
  );
}

function CredentialRow({ label, present }: { label: string; present: boolean }) {
  const { t } = useI18n();
  return (
    <li className="flex items-center justify-between gap-3 py-2 text-[13px]">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={cn(
          "inline-flex items-center gap-1.5 font-medium",
          present ? "text-success" : "text-muted-foreground",
        )}
      >
        {present ? (
          <CheckCircle2Icon className="size-4" aria-hidden="true" />
        ) : (
          <XCircleIcon className="size-4" aria-hidden="true" />
        )}
        {present ? t("whatsapp.credentials.present") : t("whatsapp.credentials.missing")}
      </span>
    </li>
  );
}

/**
 * Displays the server-computed WhatsApp connection state. Never shows a fake connected
 * state — the server only reports "connected" after a verified Graph API check (Phase 4).
 */
export function ConnectionStatus({
  resource,
  variant = "full",
}: {
  resource: AsyncResource<WhatsAppConnectionStatus>;
  variant?: "full" | "compact";
}) {
  const { t, locale } = useI18n();
  if (resource.status === "loading")
    return <LoadingSkeleton variant="panel" rows={3} label={t("whatsapp.checking")} />;
  if (resource.status === "error")
    return (
      <ErrorState
        className="py-6"
        description={t("whatsapp.statusLoadFailed")}
        onRetry={resource.reload}
      />
    );

  const status = resource.data;
  return (
    <div className="space-y-4" data-testid="whatsapp-connection-status" data-state={status.state}>
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-success-soft text-success-soft-foreground">
          <MessageCircleIcon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold">{t("whatsapp.notConfiguredTitle")}</p>
            <ConnectionStateBadge state={status.state} />
          </div>
          {variant === "full" ? (
            <p className="text-[13px] text-muted-foreground">
              {t("whatsapp.notConfiguredDescription")}
            </p>
          ) : null}
        </div>
      </div>
      {variant === "full" ? (
        <ul className="divide-y divide-border rounded-lg border border-border px-4">
          <li className="flex items-center justify-between gap-3 py-2 text-[13px]">
            <span className="text-muted-foreground">{t("whatsapp.phoneNumberId")}</span>
            <span className="font-mono">{status.phoneNumberIdMasked ?? t("common.notSet")}</span>
          </li>
          <li className="flex items-center justify-between gap-3 py-2 text-[13px]">
            <span className="text-muted-foreground">{t("whatsapp.businessAccountId")}</span>
            <span className="font-mono">
              {status.businessAccountIdMasked ?? t("common.notSet")}
            </span>
          </li>
          <li className="flex items-center justify-between gap-3 py-2 text-[13px]">
            <span className="text-muted-foreground">{t("whatsapp.apiVersion")}</span>
            <span className="font-mono">{status.apiVersion}</span>
          </li>
          <CredentialRow
            label={t("whatsapp.credentials.accessToken")}
            present={status.hasAccessToken}
          />
          <CredentialRow
            label={t("whatsapp.credentials.appSecret")}
            present={status.hasAppSecret}
          />
          <CredentialRow
            label={t("whatsapp.credentials.verifyToken")}
            present={status.hasVerifyToken}
          />
          <li className="flex items-center justify-between gap-3 py-2 text-[13px]">
            <span className="text-muted-foreground">{t("whatsapp.webhookStatus")}</span>
            <span className="font-medium">
              {status.webhook.verified
                ? t("whatsapp.webhookVerified")
                : t("whatsapp.webhookNotVerified")}
            </span>
          </li>
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {t("whatsapp.lastChecked", { time: formatTime(status.checkedAt, locale) })}
        </p>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={resource.reload}>
            <RotateCwIcon /> {t("common.refresh")}
          </Button>
          <Button asChild variant={variant === "full" ? "default" : "outline"} size="sm">
            <Link href="/admin/whatsapp/configuration">{t("whatsapp.configureConnection")}</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
