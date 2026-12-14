"use client";

import { buildTelLink, buildWhatsAppLink, formatIndianMobile, resolveBusinessWhatsAppNumber } from "@lsc/business-rules";
import { PhoneIcon } from "lucide-react";
import { WhatsAppGlyph, useBusinessSettings } from "@/features/repairs/whatsapp";
import { cn } from "@/lib/utils";

export interface CustomerContactActionsProps {
  phone: string | null | undefined;
  customerName?: string | null;
  /** Optional prefilled message for direct WhatsApp Business click-to-chat when `onWhatsAppClick` is not supplied. */
  message?: string;
  /** When provided, clicking the primary WhatsApp Business icon opens the full WhatsApp Business composer/dialog. */
  onWhatsAppClick?: () => void;
  /** Compact size for dense table rows (`sm`) or standard touch-friendly size for cards (`md`). */
  size?: "sm" | "md";
  /** Optional test ID prefix (produces `${testIdPrefix}-whatsapp` and `${testIdPrefix}-call`). */
  testIdPrefix?: string;
  className?: string;
}

/**
 * Primary WhatsApp Business icon + secondary Call icon rendered beside a customer's mobile number
 * across Admin and Staff cards, tables, and profile previews.
 *
 * Phone numbers are strictly verified as 10-digit Indian mobiles (+91) before generating `wa.me` or `tel:` links.
 */
export function CustomerContactActions({
  phone,
  customerName,
  message = "",
  onWhatsAppClick,
  size = "md",
  testIdPrefix,
  className,
}: CustomerContactActionsProps) {
  const settings = useBusinessSettings();
  const businessWaNumber = resolveBusinessWhatsAppNumber(settings.data?.profile);
  const formatted = formatIndianMobile(phone);
  const waHref = buildWhatsAppLink(phone, message);
  const telHref = buildTelLink(phone);
  const who = customerName?.trim() || formatted || "customer";
  const box = size === "sm" ? "size-9 sm:size-8" : "size-10 sm:size-9";
  const icon = size === "sm" ? "size-4 sm:size-3.5" : "size-4";
  const waTitle = formatted
    ? `WhatsApp Business (${businessWaNumber}) → ${formatted}`
    : "Valid 10-digit Indian mobile number required for WhatsApp Business";
  const callTitle = formatted
    ? `Call ${who} (${formatted})`
    : "Valid 10-digit Indian mobile number required to call";

  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5", className)}>
      {onWhatsAppClick && waHref ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onWhatsAppClick();
          }}
          aria-label={`WhatsApp Business ${who}`}
          title={waTitle}
          data-testid={testIdPrefix ? `${testIdPrefix}-whatsapp` : "contact-whatsapp-business"}
          className={cn(
            "inline-flex items-center justify-center rounded-lg bg-[#25D366] text-white shadow-xs transition-all hover:bg-[#1ebe5b] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366]/60 focus-visible:ring-offset-1",
            box,
          )}
        >
          <WhatsAppGlyph className={icon} />
        </button>
      ) : waHref ? (
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          aria-label={`WhatsApp Business ${who}`}
          title={waTitle}
          data-testid={testIdPrefix ? `${testIdPrefix}-whatsapp` : "contact-whatsapp-business"}
          className={cn(
            "inline-flex items-center justify-center rounded-lg bg-[#25D366] text-white shadow-xs transition-all hover:bg-[#1ebe5b] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366]/60 focus-visible:ring-offset-1",
            box,
          )}
        >
          <WhatsAppGlyph className={icon} />
        </a>
      ) : (
        <button
          type="button"
          disabled
          aria-label={`WhatsApp Business unavailable for ${who}`}
          title={waTitle}
          data-testid={testIdPrefix ? `${testIdPrefix}-whatsapp` : "contact-whatsapp-business"}
          className={cn(
            "inline-flex cursor-not-allowed items-center justify-center rounded-lg bg-muted text-muted-foreground opacity-50",
            box,
          )}
        >
          <WhatsAppGlyph className={icon} />
        </button>
      )}

      {telHref ? (
        <a
          href={telHref}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Call ${who}`}
          title={callTitle}
          data-testid={testIdPrefix ? `${testIdPrefix}-call` : "contact-call"}
          className={cn(
            "inline-flex items-center justify-center rounded-lg border border-border bg-background text-foreground shadow-xs transition-all hover:border-primary/40 hover:bg-muted hover:text-primary active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-1",
            box,
          )}
        >
          <PhoneIcon className={icon} />
        </a>
      ) : (
        <button
          type="button"
          disabled
          aria-label={`Call unavailable for ${who}`}
          title={callTitle}
          data-testid={testIdPrefix ? `${testIdPrefix}-call` : "contact-call"}
          className={cn(
            "inline-flex cursor-not-allowed items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground opacity-50",
            box,
          )}
        >
          <PhoneIcon className={icon} />
        </button>
      )}
    </span>
  );
}

/** Renders a formatted Indian mobile number alongside compact WhatsApp Business (primary) & Call (secondary) icon buttons. */
export function CustomerPhoneWithActions({
  phone,
  customerName,
  message,
  onWhatsAppClick,
  size = "sm",
  testIdPrefix,
  phoneClassName,
  className,
}: CustomerContactActionsProps & { phoneClassName?: string }) {
  const display = formatIndianMobile(phone) ?? phone ?? "—";
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-2", className)}>
      <span className={cn("font-mono text-xs tabular-nums text-muted-foreground", phoneClassName)}>{display}</span>
      <CustomerContactActions
        phone={phone}
        customerName={customerName}
        message={message}
        onWhatsAppClick={onWhatsAppClick}
        size={size}
        testIdPrefix={testIdPrefix}
      />
    </span>
  );
}
