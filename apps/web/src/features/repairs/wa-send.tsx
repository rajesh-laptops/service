"use client";

import { buildWhatsAppBusinessAndroidLink, buildWhatsAppLink, buildWhatsAppWebLink, formatIndianMobile } from "@lsc/business-rules";
import { CopyIcon, MonitorIcon, SmartphoneIcon } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type WaPlatform = "android" | "ios" | "desktop";

function detectPlatform(): WaPlatform {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent || "";
  if (/Android/i.test(ua)) return "android";
  // iPadOS reports itself as "Macintosh" but has touch.
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1)) return "ios";
  return "desktop";
}
const noop = () => () => undefined;

/** Android / iPhone / computer (client only; "desktop" while rendering on the server). */
export function useWaPlatform(): WaPlatform {
  return useSyncExternalStore(noop, detectPlatform, () => "desktop");
}

/** The link the "Open WhatsApp Business" button uses on this device. */
export function waOpenHref(platform: WaPlatform, phone: string, text: string): string | null {
  return platform === "android" ? buildWhatsAppBusinessAndroidLink(phone, text) : buildWhatsAppLink(phone, text);
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the textarea method (older iPhone browsers, non-secure frames) */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * Copy / Open WhatsApp Business / WhatsApp Business Web, for a message that has been checked.
 * - Android: opens the WhatsApp Business app itself (falls back to wa.me if it isn't installed).
 * - iPhone & computer: wa.me / WhatsApp Web (the device decides which WhatsApp app opens).
 * - The message is also copied when WhatsApp is opened, so it can be pasted if the text is lost.
 * - If the page is still in front a few seconds later, WhatsApp probably didn't open: say so.
 * Nothing here claims a message was sent — only the person pressing Send in WhatsApp sends it.
 */
export function WaSendActions({
  phone,
  text,
  blockedReason,
  businessNumber,
  onOpened,
  testIdPrefix = "wa",
}: {
  phone: string;
  text: string;
  /** Why the message can't be sent yet (shown instead of the open buttons). */
  blockedReason?: string | null;
  businessNumber: string;
  onOpened?: () => void;
  testIdPrefix?: string;
}) {
  const platform = useWaPlatform();
  const customer = formatIndianMobile(phone);
  const blocked = Boolean(blockedReason) || !customer;
  const href = blocked ? null : waOpenHref(platform, phone, text);
  const web = blocked ? null : buildWhatsAppWebLink(phone, text);
  const [openedAt, setOpenedAt] = useState<number | null>(null);
  const [notOpened, setNotOpened] = useState(false);
  const watch = useRef<(() => void) | null>(null);
  useEffect(() => () => watch.current?.(), []);

  const onCopy = async () => {
    const ok = await copyText(text);
    if (ok) toast.success("Message copied. Paste it in the customer's chat in WhatsApp Business.");
    else toast.error("Couldn't copy automatically. Select the message text and copy it.");
  };

  const onOpen = (kind: "app" | "web") => {
    void copyText(text); // backup: if WhatsApp opens without the text, it can be pasted
    setOpenedAt(Date.now());
    setNotOpened(false);
    onOpened?.();
    if (kind !== "app" || platform === "desktop") return;
    // Did the phone leave this page for WhatsApp? If not after 2.5 s, it probably didn't open.
    watch.current?.();
    let left = false;
    const away = () => {
      if (document.visibilityState === "hidden") left = true;
    };
    const blur = () => {
      left = true;
    };
    document.addEventListener("visibilitychange", away);
    window.addEventListener("pagehide", blur);
    window.addEventListener("blur", blur);
    const timer = window.setTimeout(() => {
      if (!left && document.visibilityState === "visible") setNotOpened(true);
      cleanup();
    }, 2500);
    const cleanup = () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", away);
      window.removeEventListener("pagehide", blur);
      window.removeEventListener("blur", blur);
      watch.current = null;
    };
    watch.current = cleanup;
  };

  return (
    <div className="space-y-3">
      {blocked ? (
        <p className="text-xs font-medium text-destructive" data-testid={`${testIdPrefix}-phone-status`} role="status">
          {blockedReason ?? "This customer's mobile number isn't a valid 10-digit Indian number. Fix it with Edit details first."}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground" data-testid={`${testIdPrefix}-phone-status`}>
          Opens a chat with <strong>{customer}</strong> with this message filled in. Check it and press <strong>Send</strong> in WhatsApp Business.
        </p>
      )}

      {openedAt ? (
        <p className="rounded-lg border border-[#25D366]/40 px-3 py-2 text-xs" data-testid={`${testIdPrefix}-opened-status`} role="status">
          WhatsApp was opened at {new Date(openedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} with the message ready (also copied). <strong>It is not sent</strong> until you press Send in WhatsApp — this app can&apos;t see whether it was sent.
        </p>
      ) : null}
      {notOpened ? (
        <div className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs" data-testid={`${testIdPrefix}-not-opened`} role="alert">
          <p className="font-semibold">WhatsApp didn&apos;t open?</p>
          <p className="mt-0.5">The message is copied. Open <strong>WhatsApp Business</strong> yourself, start a chat with {customer}, and paste it. Or tap <strong>Copy message</strong> again.</p>
        </div>
      ) : null}

      <p className="rounded-lg bg-[#25D366]/10 px-3 py-2 text-xs text-foreground" data-testid={`${testIdPrefix}-account-note`}>
        Send from the shop&apos;s official <strong>WhatsApp Business ({businessNumber})</strong>, never a personal WhatsApp.
        {platform === "android" ? " On this Android phone the button opens the WhatsApp Business app directly." : null}
      </p>
      <details className="rounded-lg border border-border px-3 py-2 text-xs" data-testid={`${testIdPrefix}-wrong-account-help`}>
        <summary className="cursor-pointer font-medium">Wrong WhatsApp opened?</summary>
        <div className="mt-2 space-y-2 text-muted-foreground">
          <p>Don&apos;t send it from there. The message is already copied:</p>
          <ol className="list-decimal space-y-1 pl-4">
            <li>Close that WhatsApp and open <strong>WhatsApp Business</strong>.</li>
            <li>Check it shows <strong>{businessNumber}</strong> (Settings → Business tools → Profile).</li>
            <li>Start a chat with {customer ?? "the customer"}, paste the message, check it, and press Send.</li>
          </ol>
          <p>
            <strong>Android:</strong> the green button always uses WhatsApp Business. If a shared link still opens personal WhatsApp: Settings → Apps → WhatsApp → Open by default → turn off &ldquo;Open supported links&rdquo;.
          </p>
          <p>
            <strong>iPhone:</strong> iPhone decides which WhatsApp app opens a link — the website can&apos;t choose. On the shop iPhone keep only WhatsApp Business installed, or use Copy message and paste in WhatsApp Business.
          </p>
          <p>
            <strong>Computer:</strong> WhatsApp Business Web must be signed in with {businessNumber}.
          </p>
        </div>
      </details>

      <div className={cn("grid grid-cols-1 gap-2", platform === "desktop" ? "sm:grid-cols-[auto_1fr_1fr]" : "sm:grid-cols-[auto_1fr]")}>
        <Button type="button" variant="outline" size="lg" className="h-11" data-testid={`${testIdPrefix}-copy`} disabled={Boolean(blockedReason)} onClick={() => void onCopy()}>
          <CopyIcon /> Copy message
        </Button>
        {href ? (
          <>
            <Button asChild size="lg" className="press-effect h-11 bg-[#25D366] text-white hover:bg-[#1ebe5b]" data-testid={`${testIdPrefix}-open`}>
              <a href={href} {...(platform === "android" ? {} : { target: "_blank", rel: "noopener noreferrer" })} onClick={() => onOpen("app")}>
                <SmartphoneIcon className="size-4" /> Open WhatsApp Business
              </a>
            </Button>
            {platform === "desktop" ? (
              <Button asChild size="lg" variant="outline" className="press-effect h-11 border-[#25D366] text-[#128C7E] hover:bg-[#25D366]/10" data-testid={`${testIdPrefix}-web`}>
                <a href={web!} target="_blank" rel="noopener noreferrer" onClick={() => onOpen("web")}>
                  <MonitorIcon className="size-4" /> WhatsApp Business Web
                </a>
              </Button>
            ) : null}
          </>
        ) : (
          <Button size="lg" disabled className={cn("h-11", platform === "desktop" && "sm:col-span-2")} data-testid={`${testIdPrefix}-open`}>
            <SmartphoneIcon className="size-4" /> Open WhatsApp Business
          </Button>
        )}
      </div>
    </div>
  );
}
