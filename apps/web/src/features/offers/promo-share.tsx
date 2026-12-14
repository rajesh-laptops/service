"use client";

import { normalizeWaPhone, resolveBusinessWhatsAppNumber } from "@lsc/business-rules";
import type { CustomerProfile } from "@lsc/shared-types";
import { orderBy } from "firebase/firestore";
import { CheckIcon, CopyIcon, Loader2Icon, MonitorIcon, RotateCcwIcon, SendIcon, Share2Icon, SmartphoneIcon, UsersIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ChatPreview, useBusinessSettings, WhatsAppGlyph } from "@/features/repairs/whatsapp";
import { runCommand } from "@/lib/api/client";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

type Mode = "one" | "all" | "group";
interface Recipient {
  id: string;
  name: string;
  phone: string;
  consent: string;
}

const waApp = (digits: string | null, text: string) => (digits ? `https://wa.me/91${digits}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`);
const waWeb = (digits: string | null, text: string) => (digits ? `https://web.whatsapp.com/send?phone=91${digits}&text=${encodeURIComponent(text)}` : `https://web.whatsapp.com/send?text=${encodeURIComponent(text)}`);
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/** Reads/writes which customers were already opened for this promotion (this device only). */
function useProgress(key: string) {
  const storageKey = `promo-progress:${key}`;
  const [done, setDone] = useState<Set<string>>(() => {
    try {
      return new Set<string>(JSON.parse(localStorage.getItem(storageKey) ?? "[]") as string[]);
    } catch {
      return new Set<string>();
    }
  });
  const save = (next: Set<string>) => {
    setDone(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify([...next]));
    } catch {
      /* private mode: progress lasts for this visit only */
    }
  };
  return { done, mark: (id: string) => save(new Set(done).add(id)), reset: () => save(new Set()) };
}

/**
 * Share a promotion (offer or laptop for sale) on WhatsApp Click-to-Chat:
 * - One customer: search or type a number.
 * - All customers: opens each customer's chat in turn with the message ready (WhatsApp can't send
 *   in bulk from a link). Progress is remembered on this device; nothing is marked "sent".
 * - Group / Status: WhatsApp opens and you pick a group, broadcast list or your Status.
 */
export function PromoShareDialog({ title, subtitle, message, progressKey, onClose }: { title: string; subtitle: string; message: string; progressKey: string; onClose: () => void }) {
  const { t } = useI18n();
  const settings = useBusinessSettings();
  const businessWaNumber = resolveBusinessWhatsAppNumber(settings.data?.profile);
  const [mode, setMode] = useState<Mode>("all");
  const [text, setText] = useState(message);
  const [greet, setGreet] = useState(true);

  // one customer
  const [phone, setPhone] = useState("");
  const [q, setQ] = useState("");
  const customers = useLiveCollection<CustomerProfile>(mode === "one" ? "customerProfiles" : null, [orderBy("updatedAt", "desc")], [mode], 300);
  const matches = useMemo(() => {
    const w = q.trim().toLowerCase();
    if (!w) return [];
    const qd = w.replace(/\D/g, "");
    return (customers.data ?? []).filter((c) => c.name?.toLowerCase().includes(w) || (qd.length >= 3 && c.phone?.includes(qd))).slice(0, 6);
  }, [customers.data, q]);
  const digits = normalizeWaPhone(phone);

  // all customers
  const [consentedOnly, setConsentedOnly] = useState(true);
  const [recipients, setRecipients] = useState<Recipient[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { done, mark, reset } = useProgress(progressKey);
  useEffect(() => {
    if (mode !== "all") return;
    let alive = true;
    void runCommand<{ recipients: Recipient[] }>("listPromotionRecipients", { consentedOnly }).then((res) => {
      if (!alive) return;
      if (res.ok) {
        setRecipients(res.data.recipients);
        setLoadError(null);
      } else setLoadError(res.error.message);
    });
    return () => {
      alive = false;
    };
  }, [mode, consentedOnly]);
  const pending = (recipients ?? []).filter((r) => !done.has(r.id));
  const personal = (name: string) => (greet && name ? `Hello ${firstName(name)},\n\n${text}` : text);
  const openFor = (r: Recipient) => {
    window.open(waApp(r.phone, personal(r.name)), "_blank", "noopener,noreferrer");
    mark(r.id);
  };

  const copy = () => void navigator.clipboard?.writeText(text).then(() => toast.success(t("wa.copied")), () => toast.error(t("wa.copyFailed")));
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto" closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><WhatsAppGlyph className="size-5 text-[#25D366]" /> {title}</DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="tablist">
          {(["all", "one", "group"] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} data-testid={`promo-mode-${m}`} className={cn("rounded-lg px-2 py-2 text-xs font-medium transition-all sm:text-sm", mode === m ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              {t(`promo.modes.${m}`)}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_minmax(0,300px)]">
          <div className="space-y-3">
            <Textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} className="text-sm" data-testid="promo-text" />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setText(message)}><RotateCcwIcon /> {t("wa.reset")}</Button>
              <Button type="button" variant="outline" size="sm" onClick={copy} data-testid="promo-copy"><CopyIcon /> {t("wa.copy")}</Button>
            </div>

            {mode === "one" ? (
              <div className="space-y-2">
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("offers.searchCustomer")} />
                {matches.length ? (
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {matches.map((c) => (
                      <li key={c.id}>
                        <button type="button" className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => { setPhone(c.phone); setQ(c.name); }}>
                          <span className="font-medium">{c.name}</span><span className="text-xs text-muted-foreground">{c.phone}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <Input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t("offers.mobileOptional")} data-testid="promo-phone" />
                {phone && !digits ? <p className="text-xs text-destructive">{t("wa.invalidPhone")}</p> : null}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Button asChild size="lg" className="h-11 bg-[#25D366] text-white hover:bg-[#1ebe5b]" disabled={!digits}>
                    <a href={digits ? waApp(digits, personal(q && !/\d/.test(q) ? q : "")) : undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!digits}><SmartphoneIcon className="size-4" /> {t("wa.open")}</a>
                  </Button>
                  <Button asChild size="lg" variant="outline" className="h-11 border-[#25D366] text-[#128C7E]" disabled={!digits}>
                    <a href={digits ? waWeb(digits, personal(q && !/\d/.test(q) ? q : "")) : undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!digits}><MonitorIcon className="size-4" /> {t("wa.openWeb")}</a>
                  </Button>
                </div>
              </div>
            ) : null}

            {mode === "all" ? (
              <div className="space-y-3" data-testid="promo-all">
                <label className="flex items-center justify-between gap-3 rounded-xl border border-border p-3 text-sm">
                  <span><span className="block font-medium">{t("promo.consentedOnly")}</span><span className="text-xs text-muted-foreground">{t("promo.consentedHint")}</span></span>
                  <Switch checked={consentedOnly} onCheckedChange={setConsentedOnly} />
                </label>
                <label className="flex items-center gap-2 text-sm"><Switch checked={greet} onCheckedChange={setGreet} /> {t("promo.greet")}</label>
                {loadError ? (
                  <p className="text-sm text-destructive">{loadError}</p>
                ) : !recipients ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2Icon className="size-4 animate-spin" /> {t("promo.loading")}</div>
                ) : !recipients.length ? (
                  <p className="text-sm text-muted-foreground">{consentedOnly ? t("promo.noneConsented") : t("promo.none")}</p>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-1.5 font-medium"><UsersIcon className="size-4" /> {t("promo.progress", { done: recipients.length - pending.length, total: recipients.length })}</span>
                        {recipients.length - pending.length > 0 ? <Button variant="ghost" size="sm" onClick={reset}><RotateCcwIcon /> {t("promo.restart")}</Button> : null}
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-[#25D366] transition-all" style={{ width: `${((recipients.length - pending.length) / recipients.length) * 100}%` }} /></div>
                    </div>
                    {pending.length ? (
                      <Button size="lg" className="press-effect h-12 w-full bg-[#25D366] text-base text-white hover:bg-[#1ebe5b]" onClick={() => openFor(pending[0]!)} data-testid="promo-next">
                        <SendIcon /> {t("promo.openNext", { name: pending[0]!.name })}
                      </Button>
                    ) : (
                      <p className="rounded-lg bg-success-soft p-3 text-sm text-success">{t("promo.allOpened")}</p>
                    )}
                    <p className="text-xs text-muted-foreground">{t("promo.howAll")}</p>
                    <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                      {recipients.map((r) => (
                        <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                          <span className="min-w-0"><span className="block truncate font-medium">{r.name}</span><span className="text-xs text-muted-foreground">+91 {r.phone}</span></span>
                          {done.has(r.id) ? (
                            <span className="flex items-center gap-1 text-xs text-muted-foreground"><CheckIcon className="size-3.5 text-[#25D366]" /> {t("promo.opened")}</span>
                          ) : (
                            <Button size="sm" variant="outline" onClick={() => openFor(r)}><WhatsAppGlyph className="size-3.5" /> {t("promo.open")}</Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            ) : null}

            {mode === "group" ? (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">{t("promo.groupHint")}</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Button asChild size="lg" className="h-11 bg-[#25D366] text-white hover:bg-[#1ebe5b]" data-testid="promo-group-app">
                    <a href={waApp(null, text)} target="_blank" rel="noopener noreferrer"><SmartphoneIcon className="size-4" /> {t("wa.open")}</a>
                  </Button>
                  <Button asChild size="lg" variant="outline" className="h-11 border-[#25D366] text-[#128C7E]">
                    <a href={waWeb(null, text)} target="_blank" rel="noopener noreferrer"><MonitorIcon className="size-4" /> {t("wa.openWeb")}</a>
                  </Button>
                  <Button size="lg" variant="outline" className="h-11" disabled={!canShare} onClick={() => void navigator.share?.({ title: subtitle, text }).catch(() => undefined)}>
                    <Share2Icon /> {t("dprofile.share")}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
          <ChatPreview text={mode === "all" && greet ? `Hello ${firstName(pending[0]?.name ?? t("offers.customer"))},\n\n${text}` : text} name={mode === "all" ? (pending[0]?.name ?? t("offers.customer")) : t("offers.customer")} />
        </div>
        <p className="rounded-lg bg-[#25D366]/10 px-3 py-2 text-xs">{t("wa.accountNote", { number: businessWaNumber })} {t("promo.noAuto")}</p>
      </DialogContent>
    </Dialog>
  );
}
