"use client";

import type { AccountStatus, BookingStatus, ServiceJobStatus } from "@lsc/constants";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { ACCOUNT_STATUS_TONE, BOOKING_STATUS_TONE, SERVICE_STATUS_TONE } from "@/config/status";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

const DOT: Record<BadgeTone, string> = {
  neutral: "bg-neutral-soft-foreground/60",
  info: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  outline: "bg-muted-foreground",
};

export interface StatusBadgeProps {
  tone: BadgeTone;
  label: string;
  dot?: boolean;
  className?: string;
}

/** Generic status pill. Color is never the only signal — the label is always present. */
export function StatusBadge({ tone, label, dot = true, className }: StatusBadgeProps) {
  return (
    <Badge tone={tone} className={className}>
      {dot ? <span aria-hidden="true" className={cn("size-1.5 rounded-full", DOT[tone])} /> : null}
      {label}
    </Badge>
  );
}

export function ServiceStatusBadge({ status }: { status: ServiceJobStatus }) {
  const t = useTranslation();
  return <StatusBadge tone={SERVICE_STATUS_TONE[status]} label={t(`status.service.${status}`)} />;
}

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  const t = useTranslation();
  return <StatusBadge tone={BOOKING_STATUS_TONE[status]} label={t(`status.booking.${status}`)} />;
}

export function AccountStatusBadge({ status }: { status: AccountStatus }) {
  const t = useTranslation();
  return <StatusBadge tone={ACCOUNT_STATUS_TONE[status]} label={t(`status.account.${status}`)} />;
}
