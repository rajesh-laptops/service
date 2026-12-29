"use client";

import {
  customerStatusText,
  formatIndianMobile,
  GOOGLE_REVIEW_URL,
  effectiveWaTemplate,
  hasServiceNote,
  stripServiceNote,
  WA_SERVICE_NOTE_DEFAULT,
  withServiceNote,
  formatAmountPlain,
  formatRupees,
  normalizeWaPhone,
  moneyVariables,
  orderBalanceVariables,
  resolveBusinessWhatsAppNumber,
  WA_MONEY_TEMPLATES,
  type OrderBalance,
  renderWaTemplate,
  templateForStatus,
  WA_TEMPLATE_KEYS,
  type WaTemplateKey,
  type WaVariables,
} from "@lsc/business-rules";
import { problemSummary, SETTINGS_DOC } from "@lsc/constants";
import type { BusinessSettingsDoc, ServiceJobDoc } from "@lsc/shared-types";
import { CheckCheckIcon, Loader2Icon, RefreshCwIcon, RotateCcwIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { BUSINESS_DEFAULTS } from "@/config/business";
import { useAuth } from "@/features/auth/auth-provider";
import { runCommand } from "@/lib/api/client";
import { useLiveDoc } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { WaSendActions } from "./wa-send";

export const WA_GREEN = "#25D366";

/** Official WhatsApp glyph (brand mark is allowed for linking to WhatsApp). */
export function WhatsAppGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3.7.3 1.2.5 1.6.6.7.2 1.3.2 1.8.1.5-.1 1.7-.7 1.9-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.3zM12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z" />
    </svg>
  );
}

export function useBusinessSettings() {
  const { profile } = useAuth();
  return useLiveDoc<BusinessSettingsDoc>(profile ? `businessSettings/${SETTINGS_DOC}` : null, [!!profile]);
}

/** The owner's saved templates (live), falling back to the built-in defaults per key. */
export function resolveTemplates(settings: BusinessSettingsDoc | null | undefined): Record<WaTemplateKey, string> {
  const saved = settings?.whatsappTemplates ?? {};
  // An untouched old built-in wording that was saved is replaced by the current default.
  return Object.fromEntries(WA_TEMPLATE_KEYS.map((k) => [k, effectiveWaTemplate(k, saved[k])])) as Record<WaTemplateKey, string>;
}

export function shopVariables(settings: BusinessSettingsDoc | null | undefined) {
  const p = settings?.profile;
  return {
    shopName: p?.businessName || BUSINESS_DEFAULTS.name,
    shopPhone: resolveBusinessWhatsAppNumber(p),
    shopAddress: p ? [p.address, p.city, p.pincode].filter(Boolean).join(", ") : `${BUSINESS_DEFAULTS.streetAddress}, ${BUSINESS_DEFAULTS.city} – ${BUSINESS_DEFAULTS.pincode}`,
  };
}

type JobForMessage = Pick<ServiceJobDoc, "customerName" | "customerPhone" | "repairId" | "code" | "laptop" | "problemDescription" | "problems" | "status" | "estimatedAmountPaise" | "finance">;

export function repairVariables(job: JobForMessage, settings: BusinessSettingsDoc | null | undefined): WaVariables {
  const repairId = job.repairId ?? job.code;
  const origin = typeof window !== "undefined" ? window.location.origin : BUSINESS_DEFAULTS.website;
  const charges = job.finance?.chargesTotalPaise ?? 0;
  const paid = job.finance?.netPaidPaise ?? 0;
  const amount = charges ? charges : job.estimatedAmountPaise;
  return {
    customerName: job.customerName?.trim() || "Customer",
    repairId,
    laptop: `${job.laptop?.brand ?? ""} ${job.laptop?.model ?? ""}`.trim() || "your laptop",
    problem: problemSummary(job.problems, job.problemDescription) || "To be checked",
    estimate: formatRupees(amount ?? null),
    paidAmount: paid > 0 ? formatRupees(paid) : "₹0",
    balance: charges ? (charges - paid > 0 ? formatRupees(charges - paid) : "Nil (fully paid)") : formatRupees(job.estimatedAmountPaise ?? null),
    reviewLink: GOOGLE_REVIEW_URL,
    status: customerStatusText(job.status),
    trackingLink: `${origin}/track?id=${encodeURIComponent(repairId)}`,
    orderId: repairId,
    orderDetails: [`${job.laptop?.brand ?? ""} ${job.laptop?.model ?? ""}`.trim(), problemSummary(job.problems, job.problemDescription)].filter(Boolean).join(" – ") || "Laptop service",
    // Screen values for previews only; the composer replaces them with freshly fetched amounts before sending.
    totalAmount: formatAmountPlain(charges || job.estimatedAmountPaise || 0),
    advanceAmount: formatAmountPlain(paid),
    balanceAmount: formatAmountPlain(Math.max(0, (charges || job.estimatedAmountPaise || 0) - paid)),
    deliveryLine: "",
    ...shopVariables(settings),
  };
}

/** Phone-style chat preview of the message (WhatsApp *bold* rendered). */
export function ChatPreview({ text, name, className }: { text: string; name: string; className?: string }) {
  const parts = text.split(/(\*[^*\n]+\*)/g);
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-border shadow-sm", className)} data-testid="wa-preview">
      <div className="flex items-center gap-2 px-3 py-2 text-white" style={{ backgroundColor: "#075E54" }}>
        <div className="flex size-8 items-center justify-center rounded-full bg-white/20 text-sm font-semibold">{name.slice(0, 1).toUpperCase()}</div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="text-[11px] opacity-80">WhatsApp Business</p>
        </div>
      </div>
      <div className="max-h-[46vh] overflow-y-auto p-3 sm:max-h-[52vh]" style={{ backgroundColor: "#ECE5DD" }}>
        <div className="ml-auto w-fit max-w-[92%] rounded-xl rounded-tr-sm px-3 py-2 text-[13px] leading-relaxed text-slate-900 shadow-sm" style={{ backgroundColor: "#DCF8C6" }}>
          <p className="break-words whitespace-pre-wrap">
            {parts.map((p, i) => (p.startsWith("*") && p.endsWith("*") && p.length > 2 ? <strong key={i}>{p.slice(1, -1)}</strong> : <span key={i}>{p}</span>))}
          </p>
          <p className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-500">
            draft <CheckCheckIcon className="size-3" />
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Choose a template, review/edit the filled message, then open WhatsApp (wa.me) to send it manually.
 * Nothing is sent by the app: WhatsApp only opens with the text ready.
 */
export function WhatsAppComposer({
  job,
  serviceId,
  open,
  onOpenChange,
  initialTemplate,
}: {
  job: JobForMessage;
  serviceId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initialTemplate?: WaTemplateKey;
}) {
  const { t } = useI18n();
  const settings = useBusinessSettings();
  const templates = useMemo(() => resolveTemplates(settings.data), [settings.data]);
  const [key, setKey] = useState<WaTemplateKey>(initialTemplate ?? templateForStatus(job.status));
  const [edited, setEdited] = useState<Record<string, string>>({});
  // "Add service charges note" — on by default for received/estimate, can be ticked for any message.
  const [noteFor, setNoteFor] = useState<Partial<Record<WaTemplateKey, boolean>>>({});
  const noteOn = noteFor[key] ?? WA_SERVICE_NOTE_DEFAULT.includes(key);
  // Order balance: amounts are fetched from the payment records each time this message is chosen or refreshed.
  const needsBalance = WA_MONEY_TEMPLATES.includes(key);
  const [tick, setTick] = useState(0);
  const [balance, setBalance] = useState<{ tick: number; data: OrderBalance | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!needsBalance) return;
    let live = true;
    // One automatic retry for a dropped mobile connection / timeout; then show the real reason.
    const attempt = (n: number) =>
      void runCommand<OrderBalance>("getOrderBalance", { serviceId }, undefined, { timeoutMs: 12_000 }).then((res) => {
        if (!live) return;
        if (!res.ok && n === 0 && (res.error.rule === "TIMEOUT" || res.error.rule === "NETWORK" || res.error.code === "INTERNAL")) return attempt(1);
        setBalance(res.ok ? { tick, data: res.data, error: null } : { tick, data: null, error: res.error.message || "Something went wrong." });
      });
    attempt(0);
    return () => {
      live = false;
    };
  }, [needsBalance, serviceId, tick]);
  const balanceReady = !needsBalance || (balance?.tick === tick && !!balance.data);
  const balanceVars = !needsBalance || !balanceReady
    ? null
    : key === "order_balance"
      ? orderBalanceVariables(balance!.data, (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }))
      : moneyVariables(balance!.data);
  const blocked = needsBalance && (!balanceReady || !balanceVars);
  const vars = { ...repairVariables(job, settings.data), ...(balanceVars ?? {}) };
  // Never keep an edited order message after the amounts are refreshed (it could hold old numbers).
  const text = withServiceNote((needsBalance ? undefined : edited[key]) ?? renderWaTemplate(templates[key], vars), noteOn);
  // Checked before the message can be sent: mobile, Repair ID, laptop, and (money messages) fresh amounts.
  const balanceError = needsBalance && balance?.tick === tick && balance.error ? balance.error : null;
  const repairIdOk = Boolean((job.repairId ?? job.code)?.trim());
  const laptopOk = Boolean(`${job.laptop?.brand ?? ""} ${job.laptop?.model ?? ""}`.trim());
  const phoneOk = Boolean(normalizeWaPhone(job.customerPhone));
  const blockedReason = !phoneOk
    ? null // WaSendActions explains an invalid mobile number
    : !repairIdOk
      ? "This repair has no Repair ID, so the message can't be sent. Reopen the repair and try again."
      : !laptopOk
        ? "The laptop brand/model is missing on this repair. Add it with Edit details first."
        : needsBalance && !balanceReady
          ? balanceError
            ? `Couldn't check the latest amounts: ${balanceError} Tap Retry above.`
            : "Checking the latest amounts…"
          : needsBalance && !balanceVars
            ? "No amount on this repair yet. Add the estimate or create the invoice first."
            : null;
  const verifiedAmount = needsBalance && balanceReady && balance?.data ? formatRupees(Math.max(0, balance.data.totalPaise - balance.data.receivedPaise)) : null;
  // History entry only — WhatsApp opens; the person still has to press Send there. Repeated clicks
  // within a few seconds are not logged again (the server also ignores repeats within a minute).
  const [opened, setOpened] = useState<{ key: WaTemplateKey; atMs: number; saved: boolean | null } | null>(null);
  const logOpened = () => {
    if (opened && opened.key === key && Date.now() - opened.atMs < 5_000) return;
    // (Not "sent": WhatsApp only opens. The history says "opened".)
    const at = Date.now();
    setOpened({ key, atMs: at, saved: null });
    void runCommand("logWhatsAppOpened", { serviceId, template: key }).then((res) => setOpened((o) => (o && o.atMs === at ? { ...o, saved: res.ok } : o)));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setEdited({});
      }}
    >
      <DialogContent className="max-w-3xl" closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <WhatsAppGlyph className="size-5 text-[#25D366]" /> {t("wa.composeTitle")}
          </DialogTitle>
          <DialogDescription>
            {job.customerName} · {job.repairId ?? job.code}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_minmax(0,300px)]">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 sm:grid-cols-3" role="tablist" aria-label={t("wa.template")}>
              {WA_TEMPLATE_KEYS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={k === key}
                  data-testid={`wa-template-${k}`}
                  onClick={() => setKey(k)}
                  className={cn("rounded-lg px-2 py-1.5 text-xs font-medium transition-all", k === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                >
                  {t(`wa.templates.${k}`)}
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="wa-text" className="text-sm font-medium">{t("wa.message")}</label>
                {edited[key] !== undefined ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setEdited(({ [key]: _drop, ...rest }) => rest)}>
                    <RotateCcwIcon /> {t("wa.reset")}
                  </Button>
                ) : null}
              </div>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border px-3 py-2 text-xs" data-testid="wa-service-note">
                <input type="checkbox" className="mt-0.5 size-4 accent-[#25D366]" checked={noteOn} onChange={(e) => setNoteFor((p) => ({ ...p, [key]: e.target.checked }))} />
                <span>
                  <span className="font-medium">Add service charges note</span>
                  <span className="block text-muted-foreground">Inspection &amp; estimation ₹1,500 · Detailed diagnosis ₹300 · approval mandatory — shown at the top of the message.</span>
                </span>
              </label>
              {needsBalance ? (
                <div className={cn("flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs", blocked && balanceReady ? "bg-warning-soft text-foreground" : "bg-muted text-muted-foreground")} data-testid="wa-balance-status">
                  <span>
                    {!balanceReady
                      ? balance?.tick === tick && balance.error
                        ? `Couldn't check the latest amounts: ${balance.error} Tap Retry.`
                        : "Checking the latest payments…"
                      : !balanceVars
                        ? "No order amount yet. Add the estimate or create the invoice first."
                        : balance!.data!.source === "estimate"
                          ? "Amounts are from the estimate (no invoice yet). Checked just now."
                          : "Amounts are from the payment records. Checked just now."}
                  </span>
                  <Button type="button" variant="ghost" size="sm" className="h-7 shrink-0" onClick={() => setTick((n) => n + 1)} aria-label="Refresh amounts" data-testid="wa-balance-refresh">
                    {!balanceReady && !(balance?.tick === tick && balance.error) ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
                    {balance?.tick === tick && balance.error ? "Retry" : null}
                  </Button>
                </div>
              ) : null}
              <Textarea id="wa-text" rows={12} value={text} readOnly={needsBalance} onChange={(e) => {
                  // Typing or deleting the note by hand updates the option too.
                  const v = e.target.value;
                  setNoteFor((p) => ({ ...p, [key]: hasServiceNote(v) }));
                  setEdited((m) => ({ ...m, [key]: stripServiceNote(v) }));
                }} data-testid="wa-text" className="font-[inherit] text-sm" />
              <p className="text-xs text-muted-foreground">{needsBalance ? "Amounts can't be typed here, so the customer always gets the real balance." : t("wa.editHint")}</p>
            </div>
          </div>
          <ChatPreview text={text} name={job.customerName} />
        </div>
        <div className="space-y-3 border-t border-border pt-4">
          {!blockedReason && phoneOk ? (
            <p className="text-xs text-muted-foreground" data-testid="wa-checks">
              ✓ Checked: {formatIndianMobile(job.customerPhone)} · {job.repairId ?? job.code} · {`${job.laptop?.brand ?? ""} ${job.laptop?.model ?? ""}`.trim()}
              {verifiedAmount ? ` · balance ${verifiedAmount === "To be confirmed" ? "Nil" : verifiedAmount}` : ""}
            </p>
          ) : null}
          <WaSendActions
            phone={job.customerPhone}
            text={text}
            blockedReason={blockedReason}
            businessNumber={resolveBusinessWhatsAppNumber(settings.data?.profile)}
            onOpened={logOpened}
          />
          {opened && opened.key === key && opened.saved === false ? <p className="text-xs text-destructive">Couldn&apos;t save this to the repair history.</p> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Green WhatsApp button that opens the composer. */
export function WhatsAppButton({ job, serviceId, size = "sm", label, initialTemplate, className }: { job: JobForMessage; serviceId: string; size?: "sm" | "default" | "lg" | "icon"; label?: string; initialTemplate?: WaTemplateKey; className?: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        size={size}
        onClick={() => setOpen(true)}
        className={cn("press-effect bg-[#25D366] text-white hover:bg-[#1ebe5b]", className)}
        aria-label={label ?? t("wa.send")}
        data-testid="wa-button"
      >
        <WhatsAppGlyph className="size-4" />
        {size === "icon" ? null : (label ?? t("wa.send"))}
      </Button>
      {open ? <WhatsAppComposer job={job} serviceId={serviceId} open={open} onOpenChange={setOpen} initialTemplate={initialTemplate} /> : null}
    </>
  );
}
