"use client";

import type { AccountStatus, BookingStatus, EstimateStatus, ServiceStatus, SubmissionStatus } from "@lsc/constants";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { ACCOUNT_TONE, BOOKING_TONE, ESTIMATE_TONE, SERVICE_TONE, SUBMISSION_TONE } from "@/config/status";
import { useTranslation } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

const DOT: Record<BadgeTone, string> = {
  neutral: "bg-neutral-soft-foreground/60",
  info: "bg-primary",
  accent: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  outline: "bg-muted-foreground",
};

export function StatusBadge({ tone, label, dot = true, className }: { tone: BadgeTone; label: string; dot?: boolean; className?: string }) {
  return (
    <Badge tone={tone} className={className}>
      {dot ? <span aria-hidden="true" className={cn("size-1.5 rounded-full", DOT[tone])} /> : null}
      {label}
    </Badge>
  );
}

function make<S extends string>(tones: Record<S, BadgeTone>, prefix: string) {
  return function Typed({ status }: { status: S }) {
    const t = useTranslation();
    return <StatusBadge tone={tones[status] ?? "neutral"} label={t(`${prefix}.${status}` as TranslationKey)} />;
  };
}

export const ServiceStatusBadge = make<ServiceStatus>(SERVICE_TONE, "status.service");
export const BookingStatusBadge = make<BookingStatus>(BOOKING_TONE, "status.booking");
export const SubmissionStatusBadge = make<SubmissionStatus>(SUBMISSION_TONE, "status.submission");
export const AccountStatusBadge = make<AccountStatus>(ACCOUNT_TONE, "status.account");
export const EstimateStatusBadge = make<EstimateStatus>(ESTIMATE_TONE, "status.estimate");
