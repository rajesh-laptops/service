"use client";

import type { WhatsAppMessageStatus } from "@lsc/constants";
import { StatusBadge } from "@/components/feedback/status-badge";
import { MESSAGE_STATUS_TONE } from "@/config/status";
import { useTranslation } from "@/lib/i18n/provider";

export function MessageStatusBadge({ status }: { status: WhatsAppMessageStatus }) {
  const t = useTranslation();
  return <StatusBadge tone={MESSAGE_STATUS_TONE[status]} label={t(`status.message.${status}`)} />;
}
