"use client";

import { buildWhatsAppLink, buildWhatsAppWebLink, formatIndianMobile, renderWaTemplate, resolveBusinessWhatsAppNumber, WA_SIGNATURE } from "@lsc/business-rules";
import type { ServiceJobDoc } from "@lsc/shared-types";
import { ChevronRightIcon, MessageSquareTextIcon, MonitorIcon, ReceiptIcon, SmartphoneIcon, WrenchIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Money } from "@/components/app/money";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { ChatPreview, resolveTemplates, shopVariables, useBusinessSettings, WhatsAppComposer, WhatsAppGlyph } from "@/features/repairs/whatsapp";
import { runCommand } from "@/lib/api/client";
import { useLiveDoc } from "@/lib/data/firestore-hooks";
import { formatPhone } from "@/lib/utils/format";
import type { CustomerProfileData } from "./customers-page";

type Pick = { kind: "repair"; serviceId: string } | { kind: "invoice"; invoiceId: string } | { kind: "general" } | null;

/** The repair's live record feeds the normal repair message composer (templates, fresh amounts, preview). */
function RepairMessage({ serviceId, onClose }: { serviceId: string; onClose: () => void }) {
  const job = useLiveDoc<ServiceJobDoc>(`serviceJobs/${serviceId}`, [serviceId]);
  if (job.status === "loading") return <div className="skeleton-shimmer h-24 rounded-lg bg-muted" />;
  if (!job.data) return <p className="text-sm text-destructive">This repair can&apos;t be opened.</p>;
  return <WhatsAppComposer job={job.data} serviceId={serviceId} open onOpenChange={(o) => { if (!o) onClose(); }} />;
}

/** Counter invoice: the "Order received – payment balance" template, with amounts re-read from the invoice now. */
function InvoiceMessage({ data, invoiceId }: { data: CustomerProfileData; invoiceId: string }) {
  const settings = useBusinessSettings();
  const [fresh, setFresh] = useState<CustomerProfileData | null | "error">(null);
  useEffect(() => {
    let live = true;
    void runCommand<CustomerProfileData>("getCustomerHistory", { customerId: data.customer.id }).then((res) => {
      if (live) setFresh(res.ok ? res.data : "error");
    });
    return () => {
      live = false;
    };
  }, [data.customer.id]);
  if (fresh === null) return <p className="text-sm text-muted-foreground">Checking the latest payments…</p>;
  if (fresh === "error") return <p className="text-sm text-destructive">Couldn&apos;t load the latest amounts. Try again.</p>;
  const inv = fresh.invoices.find((i) => i.invoiceId === invoiceId);
  if (!inv) return <p className="text-sm text-destructive">This invoice is no longer available.</p>;
  const fmt = (p: number) => (Math.max(0, p) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const text = renderWaTemplate(resolveTemplates(settings.data).order_balance, {
    ...shopVariables(settings.data),
    customerName: fresh.customer.name,
    orderId: inv.code,
    orderDetails: `Invoice ${inv.code}`,
    totalAmount: fmt(inv.totalPaise),
    advanceAmount: fmt(inv.paidPaise),
    balanceAmount: fmt(inv.totalPaise - inv.paidPaise),
    deliveryLine: "",
  });
  return <SendBlock phone={fresh.customer.phone} name={fresh.customer.name} text={text} />;
}

function GeneralMessage({ data }: { data: CustomerProfileData }) {
  const settings = useBusinessSettings();
  const [body, setBody] = useState("");
  const text = renderWaTemplate(`Dear {customerName},\n\n${body.trim() || "…"}\n\n${WA_SIGNATURE}`, { ...shopVariables(settings.data), customerName: data.customer.name });
  return (
    <div className="space-y-3">
      <Textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Type your message" data-testid="cwa-general-text" />
      <SendBlock phone={data.customer.phone} name={data.customer.name} text={text} disabled={!body.trim()} />
    </div>
  );
}

function SendBlock({ phone, name, text, disabled }: { phone: string; name: string; text: string; disabled?: boolean }) {
  const settings = useBusinessSettings();
  const businessWaNumber = resolveBusinessWhatsAppNumber(settings.data?.profile);
  const formattedCustomer = formatIndianMobile(phone);
  const link = disabled ? null : buildWhatsAppLink(phone, text);
  const web = disabled ? null : buildWhatsAppWebLink(phone, text);
  const [openedAt, setOpenedAt] = useState<number | null>(null);
  const markOpened = () => {
    setOpenedAt((prev) => (prev && Date.now() - prev < 5_000 ? prev : Date.now()));
  };
  return (
    <div className="space-y-3">
      <ChatPreview text={text} name={name} />
      {formattedCustomer ? (
        <p className="text-xs text-muted-foreground">
          To {formattedCustomer} · send from official <strong>WhatsApp Business ({businessWaNumber})</strong>, not personal WhatsApp.
        </p>
      ) : (
        <p className="text-xs font-medium text-destructive">
          Customer mobile number isn&apos;t a valid 10-digit Indian mobile. Update it before opening WhatsApp Business.
        </p>
      )}
      {openedAt ? (
        <p className="rounded-lg border border-[#25D366]/40 px-3 py-2 text-xs" role="status" data-testid="cwa-opened">
          Opened in WhatsApp Business at {new Date(openedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}. Message is prepared only — press <strong>Send</strong> in WhatsApp Business (the app can&apos;t confirm delivery).
        </p>
      ) : null}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {link ? (
          <>
            <Button asChild size="lg" className="h-11 bg-[#25D366] text-white hover:bg-[#1ebe5b]" data-testid="cwa-open"><a href={link} target="_blank" rel="noopener noreferrer" onClick={markOpened}><SmartphoneIcon /> Open WhatsApp Business</a></Button>
            <Button asChild size="lg" variant="outline" className="h-11 border-[#25D366] text-[#128C7E]"><a href={web!} target="_blank" rel="noopener noreferrer" onClick={markOpened}><MonitorIcon /> WhatsApp Business Web</a></Button>
          </>
        ) : (
          <Button size="lg" disabled className="h-11 sm:col-span-2" data-testid="cwa-open"><WhatsAppGlyph className="size-5" /> Open WhatsApp Business</Button>
        )}
      </div>
    </div>
  );
}

/**
 * WhatsApp Business from the customer profile (admin and staff). Pick what the message is about — one of
 * the customer's repairs (all repair templates, live amounts), an unpaid invoice, or a short general
 * message — then preview and open WhatsApp Business on the customer's registered mobile number.
 */
export function CustomerWhatsAppButton({ data, openExternal, onOpenExternalChange }: { data: CustomerProfileData; openExternal?: boolean; onOpenExternalChange?: (open: boolean) => void }) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openExternal ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenExternalChange?.(next);
  };
  const [pick, setPick] = useState<Pick>(null);
  const c = data.customer;
  const unpaid = data.invoices.filter((i) => i.kind === "counter" && i.balancePaise > 0);
  const close = () => { setOpen(false); setPick(null); };

  if (pick?.kind === "repair") return <RepairMessage serviceId={pick.serviceId} onClose={close} />;

  return (
    <>
      <Button size="sm" className="bg-[#25D366] text-white hover:bg-[#1ebe5b]" onClick={() => setOpen(true)} data-testid="customer-whatsapp" aria-label={`WhatsApp Business ${c.name}`}>
        <WhatsAppGlyph className="size-4" /> WhatsApp Business
      </Button>
      <Dialog open={open} onOpenChange={(o) => { if (!o) close(); }}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><WhatsAppGlyph className="size-5 text-[#25D366]" /> WhatsApp Business · {c.name}</DialogTitle>
            <DialogDescription>{formatPhone(c.phone)} · {c.code}</DialogDescription>
          </DialogHeader>
          {pick?.kind === "invoice" ? (
            <InvoiceMessage data={data} invoiceId={pick.invoiceId} />
          ) : pick?.kind === "general" ? (
            <GeneralMessage data={data} />
          ) : (
            <div className="space-y-2" data-testid="cwa-choices">
              <p className="text-sm text-muted-foreground">What is the message about?</p>
              {data.repairs.map((r) => (
                <button key={r.serviceId} type="button" onClick={() => setPick({ kind: "repair", serviceId: r.serviceId })} className="flex w-full items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-left text-sm hover:bg-muted/50" data-testid={`cwa-repair-${r.serviceId}`}>
                  <WrenchIcon className="size-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1"><span className="font-mono text-xs font-semibold text-primary">{r.repairId}</span> <span className="truncate">{r.laptop}</span></span>
                  <ChevronRightIcon className="size-4 text-muted-foreground" />
                </button>
              ))}
              {unpaid.map((i) => (
                <button key={i.invoiceId} type="button" onClick={() => setPick({ kind: "invoice", invoiceId: i.invoiceId })} className="flex w-full items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-left text-sm hover:bg-muted/50" data-testid={`cwa-invoice-${i.invoiceId}`}>
                  <ReceiptIcon className="size-4 shrink-0 text-warning" />
                  <span className="flex-1">Balance due · {i.code}</span>
                  <span className="text-xs font-semibold text-warning"><Money paise={i.balancePaise} /></span>
                </button>
              ))}
              <button type="button" onClick={() => setPick({ kind: "general" })} className="flex w-full items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-left text-sm hover:bg-muted/50" data-testid="cwa-general">
                <MessageSquareTextIcon className="size-4 shrink-0 text-muted-foreground" />
                <span className="flex-1">General message</span>
                <ChevronRightIcon className="size-4 text-muted-foreground" />
              </button>
            </div>
          )}
          {pick ? <Button variant="ghost" size="sm" className="self-start" onClick={() => setPick(null)}>← Back</Button> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
