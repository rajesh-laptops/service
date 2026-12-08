"use client";

import { computeInvoiceTotals, GST_RATES_BPS, type InvoicePaymentStatus } from "@lsc/business-rules";
import { LAPTOP_BRANDS, PAYMENT_METHODS } from "@lsc/constants";
import { AlertCircleIcon, CheckCircle2Icon, FileDownIcon, Loader2Icon, PlusIcon, PrinterIcon, ReceiptIcon, RefreshCwIcon, SendIcon, Trash2Icon, XCircleIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, inputClassName, Textarea } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-provider";
import { newRequestId, runCommand } from "@/lib/api/client";
import { cn } from "@/lib/utils";

/* -------------------------------- helpers --------------------------------- */

export const PAYMENT_STATUS_LABEL: Record<InvoicePaymentStatus, string> = { paid: "Paid", partial: "Partial", unpaid: "Unpaid" };
const PAYMENT_METHOD_LABEL: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", bank_transfer: "Bank transfer", cheque: "Cheque", other: "Other" };

/** "1,234.50" → 123450 paise; empty → 0; invalid → NaN. */
export function rupeesToPaise(v: string): number {
  const s = v.replace(/[,\s₹]/g, "");
  if (!s) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return Number.NaN;
  return Math.round(Number(s) * 100);
}

/** Public link to the invoice PDF (works only with its secret token). */
export function invoiceShareUrl(invoiceId: string, token: string): string {
  const origin = typeof window === "undefined" ? "https://laptoprefix.in" : window.location.origin;
  return `${origin}/api/i/${encodeURIComponent(invoiceId)}/${encodeURIComponent(token)}`;
}

/** WhatsApp Click-to-Chat link to the customer with the invoice link. Staff press Send in WhatsApp. */
export function invoiceWhatsappHref(o: { customerName: string; customerPhone: string; code: string; totalPaise: number; invoiceId: string; shareToken: string; businessName?: string }): string {
  const digits = o.customerPhone.replace(/\D/g, "").replace(/^0+/, "");
  const to = digits.length === 10 ? `91${digits}` : digits;
  const amount = (o.totalPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const text = [
    `Hello ${o.customerName},`,
    ``,
    `Thank you for your purchase at ${o.businessName ?? "Rajesh Laptop Repairs"}.`,
    `Invoice ${o.code} — total Rs. ${amount}.`,
    ``,
    `Download your invoice (PDF): ${invoiceShareUrl(o.invoiceId, o.shareToken)}`,
  ].join("\n");
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

function Field({ label, children, error, hint, className }: { label: string; children: ReactNode; error?: string | null; hint?: string; className?: string }) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="text-sm font-medium">{label}</span>
      {children}
      {error ? <span className="block text-xs text-destructive" role="alert">{error}</span> : hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

function PaymentStatusBadge({ status }: { status: InvoicePaymentStatus }) {
  return <Badge tone={status === "paid" ? "success" : status === "partial" ? "warning" : "neutral"}>{PAYMENT_STATUS_LABEL[status]}</Badge>;
}

/** GST rate, payment status, amount received and method — shared by invoices and laptop sales. */
function PaymentFields({ gst, setGst, status, setStatus, paid, setPaid, method, setMethod, totalPaise, errors }: {
  gst: number; setGst: (v: number) => void; status: InvoicePaymentStatus; setStatus: (v: InvoicePaymentStatus) => void;
  paid: string; setPaid: (v: string) => void; method: string; setMethod: (v: string) => void; totalPaise: number; errors: Record<string, string>;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="GST">
        <select className={inputClassName} value={gst} onChange={(e) => setGst(Number(e.target.value))} data-testid="invoice-gst">
          {GST_RATES_BPS.map((r) => <option key={r} value={r}>{r === 0 ? "No GST" : `${r / 100}% (CGST ${r / 200}% + SGST ${r / 200}%)`}</option>)}
        </select>
      </Field>
      <Field label="Payment status">
        <select className={inputClassName} value={status} onChange={(e) => setStatus(e.target.value as InvoicePaymentStatus)} data-testid="invoice-payment-status">
          {(["paid", "partial", "unpaid"] as const).map((s) => <option key={s} value={s}>{PAYMENT_STATUS_LABEL[s]}</option>)}
        </select>
      </Field>
      {status === "partial" ? (
        <Field label="Amount received (₹)" error={errors.paidPaise} hint={totalPaise ? `Must be less than the total` : undefined}>
          <Input inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="0.00" data-testid="invoice-paid" />
        </Field>
      ) : null}
      {status !== "unpaid" ? (
        <Field label="Payment method">
          <select className={inputClassName} value={method} onChange={(e) => setMethod(e.target.value)} data-testid="invoice-method">
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABEL[m] ?? m}</option>)}
          </select>
        </Field>
      ) : null}
    </div>
  );
}

function TotalsBox({ totals }: { totals: ReturnType<typeof computeInvoiceTotals> | null }) {
  if (!totals) return null;
  const row = (label: string, paise: number, strong = false) => (
    <div className={cn("flex justify-between gap-4", strong && "border-t border-border pt-2 text-base font-bold")}><span className={strong ? "" : "text-muted-foreground"}>{label}</span><Money paise={paise} /></div>
  );
  return (
    <div className="space-y-1.5 rounded-xl border border-border bg-muted/30 p-4 text-sm" data-testid="invoice-totals">
      {row("Subtotal", totals.subtotalPaise)}
      {totals.discountPaise ? row("Discount", -totals.discountPaise) : null}
      {totals.gstRateBps ? (
        <>
          {row("Taxable value", totals.taxableValuePaise)}
          {row(`CGST ${totals.gstRateBps / 200}%`, totals.cgstPaise)}
          {row(`SGST ${totals.gstRateBps / 200}%`, totals.sgstPaise)}
        </>
      ) : null}
      {row("Total", totals.totalPaise, true)}
    </div>
  );
}

export type WhatsAppDeliveryStatus = "not_configured" | "sending" | "sent" | "delivered" | "read" | "failed";

export interface WhatsAppDeliveryState {
  status: WhatsAppDeliveryStatus;
  templateName?: string;
  templateLanguage?: string;
  recipientPhone?: string | null;
  messageId?: string | null;
  mediaId?: string | null;
  attempts?: number;
  lastAttemptAtMs?: number | null;
  sentAtMs?: number | null;
  deliveredAtMs?: number | null;
  readAtMs?: number | null;
  lastError?: string | null;
}

interface Issued {
  invoiceId: string;
  code: string;
  totalPaise: number;
  customerName: string;
  customerPhone: string;
  shareToken: string;
  duplicate?: boolean;
  whatsappDelivery?: WhatsAppDeliveryState | null;
}

function WhatsAppStatusBadge({ delivery }: { delivery?: WhatsAppDeliveryState | null }) {
  if (!delivery) return <Badge tone="neutral">Pending</Badge>;
  switch (delivery.status) {
    case "read":
      return <Badge tone="success" data-testid="wa-status-badge">PDF read</Badge>;
    case "delivered":
      return <Badge tone="success" data-testid="wa-status-badge">PDF delivered</Badge>;
    case "sent":
      return <Badge tone="success" data-testid="wa-status-badge">PDF sent</Badge>;
    case "sending":
      return <Badge tone="warning" data-testid="wa-status-badge">Sending PDF…</Badge>;
    case "failed":
      return <Badge tone="danger" data-testid="wa-status-badge">Send failed</Badge>;
    case "not_configured":
    default:
      return <Badge tone="neutral" data-testid="wa-status-badge">Manual link only</Badge>;
  }
}

function RetryWhatsAppButton({
  invoiceId,
  delivery,
  onRetried,
  label = "Retry WhatsApp PDF",
  size = "sm",
  testId,
}: {
  invoiceId: string;
  delivery?: WhatsAppDeliveryState | null;
  onRetried: (next: WhatsAppDeliveryState) => void;
  label?: string;
  size?: "sm" | "default";
  testId?: string;
}) {
  const [busy, setBusy] = useState(false);
  const canRetry = !delivery || delivery.status === "failed" || delivery.status === "not_configured";
  if (!canRetry) return null;
  async function retry() {
    setBusy(true);
    const res = await runCommand<{ invoiceId: string; whatsappDelivery: WhatsAppDeliveryState }>("retryInvoiceWhatsApp", { invoiceId });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error.message);
      return;
    }
    const next = res.data.whatsappDelivery;
    onRetried(next);
    if (next.status === "sent" || next.status === "delivered" || next.status === "read") {
      toast.success("Invoice PDF sent on WhatsApp");
    } else {
      toast.error(next.lastError ?? "WhatsApp delivery is not ready.");
    }
  }
  return (
    <Button type="button" size={size} variant="outline" onClick={retry} disabled={busy} data-testid={testId ?? `invoice-wa-retry-${invoiceId}`}>
      {busy ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} {label}
    </Button>
  );
}

/** Shown after an invoice is created: automatic WhatsApp PDF status, download, print and manual fallback. */
export function InvoiceIssuedPanel({
  issued,
  onNew,
  historyHref,
  title = "Invoice created",
  onWhatsAppChange,
}: {
  issued: Issued;
  onNew?: () => void;
  historyHref?: string;
  title?: string;
  onWhatsAppChange?: (next: WhatsAppDeliveryState) => void;
}) {
  const pdf = `/api/product-invoices/${issued.invoiceId}`;
  const [override, setOverride] = useState<{ invoiceId: string; delivery: WhatsAppDeliveryState } | null>(null);
  const delivery = override?.invoiceId === issued.invoiceId ? override.delivery : (issued.whatsappDelivery ?? null);

  const sentOk = delivery?.status === "sent" || delivery?.status === "delivered" || delivery?.status === "read";
  return (
    <div className="space-y-4 rounded-2xl border border-success/30 bg-success-soft/40 p-5" data-testid="invoice-issued">
      <div className="flex items-start gap-3">
        <CheckCircle2Icon className="mt-0.5 size-6 shrink-0 text-success" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-lg font-semibold">{title}{issued.duplicate ? " (already saved)" : ""}</p>
            {delivery ? <WhatsAppStatusBadge delivery={delivery} /> : null}
          </div>
          <p className="text-sm text-muted-foreground"><span className="font-mono">{issued.code}</span> · {issued.customerName} · <Money paise={issued.totalPaise} /></p>
        </div>
      </div>

      {delivery ? (
        <div
          className={cn(
            "rounded-xl border px-3.5 py-2.5 text-xs",
            sentOk
              ? "border-success/30 bg-success-soft/50 text-foreground"
              : delivery.status === "failed"
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : "border-border bg-background/70 text-muted-foreground",
          )}
          data-testid="invoice-whatsapp-status"
        >
          {sentOk ? (
            <p>
              Automatic WhatsApp PDF delivered using template <span className="font-mono font-medium">{delivery.templateName ?? "invoice_generated"}</span>
              {delivery.messageId ? <> · ID <span className="font-mono">{delivery.messageId}</span></> : null}.
            </p>
          ) : delivery.status === "failed" ? (
            <p className="flex items-start gap-2">
              <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />
              <span>Automatic WhatsApp delivery failed: {delivery.lastError ?? "Unknown error."} You can retry below or send manually.</span>
            </p>
          ) : (
            <p>{delivery.lastError ?? "WhatsApp Cloud API is not configured yet — use the manual WhatsApp link below."}</p>
          )}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <RetryWhatsAppButton
          invoiceId={issued.invoiceId}
          delivery={delivery}
          onRetried={(next) => {
            setOverride({ invoiceId: issued.invoiceId, delivery: next });
            onWhatsAppChange?.(next);
          }}
          testId="invoice-whatsapp-retry"
        />
        <Button asChild className="bg-[#25D366] text-white hover:bg-[#1ebe5a]" data-testid="invoice-whatsapp">
          <a href={invoiceWhatsappHref(issued)} target="_blank" rel="noopener noreferrer"><SendIcon /> {sentOk ? "Open WhatsApp chat" : "Send PDF on WhatsApp"}</a>
        </Button>
        <Button asChild variant="outline"><a href={`${pdf}?download=1`} data-testid="invoice-download"><FileDownIcon /> Download</a></Button>
        <Button asChild variant="outline"><a href={pdf} target="_blank" rel="noreferrer" data-testid="invoice-print"><PrinterIcon /> Print</a></Button>
        {onNew ? <Button variant="ghost" onClick={onNew}><PlusIcon /> New invoice</Button> : null}
        {historyHref ? <Button asChild variant="ghost"><Link href={historyHref}><ReceiptIcon /> Invoice history</Link></Button> : null}
      </div>
    </div>
  );
}

/* ------------------------------ invoice builder ----------------------------- */

interface ItemRow { key: string; productName: string; brand: string; model: string; quantity: string; unitPrice: string; discount: string }
const blankItem = (): ItemRow => ({ key: newRequestId(), productName: "", brand: "", model: "", quantity: "1", unitPrice: "", discount: "" });

export function InvoiceBuilderPage({ historyHref }: { historyHref: string }) {
  const { profile } = useAuth();
  const searchParams = useSearchParams();
  const allowed = profile?.role === "admin" || (profile?.role === "staff" && profile.permissions.includes("invoices.create" as never));
  const [requestId, setRequestId] = useState(newRequestId);
  const [customerName, setCustomerName] = useState(() => searchParams?.get("customerName") ?? "");
  const [customerPhone, setCustomerPhone] = useState(() => searchParams?.get("customerPhone") ?? "");
  const [serviceId] = useState(() => searchParams?.get("serviceId") ?? "");
  const [items, setItems] = useState<ItemRow[]>(() => [blankItem()]);
  const [gst, setGst] = useState(0);
  const [status, setStatus] = useState<InvoicePaymentStatus>("paid");
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState<string>("cash");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<Issued | null>(null);

  const parsed = items.map((r) => ({ productName: r.productName.trim(), brand: r.brand.trim(), model: r.model.trim() || null, quantity: Number(r.quantity), unitPricePaise: rupeesToPaise(r.unitPrice), discountPaise: rupeesToPaise(r.discount) }));
  const totals = useMemo(() => {
    try {
      const ok = parsed.every((p) => Number.isInteger(p.quantity) && p.quantity >= 1 && Number.isFinite(p.unitPricePaise) && Number.isFinite(p.discountPaise) && p.discountPaise <= p.quantity * p.unitPricePaise);
      return ok ? computeInvoiceTotals(parsed, gst) : null;
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- parsed is derived from items
  }, [items, gst]);

  const setItem = (key: string, patch: Partial<ItemRow>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const reset = () => {
    setRequestId(newRequestId());
    setCustomerName(""); setCustomerPhone(""); setItems([blankItem()]); setGst(0); setStatus("paid"); setPaid(""); setMethod("cash"); setNotes(""); setErrors({}); setIssued(null);
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (customerName.trim().length < 2) errs.customerName = "Enter the customer's name.";
    if (!/^(\+?91)?[6-9]\d{9}$/.test(customerPhone.replace(/[\s-]/g, ""))) errs.customerPhone = "Enter a valid 10-digit mobile number.";
    parsed.forEach((p, i) => {
      if (!p.productName) errs[`items.${i}.productName`] = "Required";
      if (!p.brand) errs[`items.${i}.brand`] = "Required";
      if (!Number.isInteger(p.quantity) || p.quantity < 1) errs[`items.${i}.quantity`] = "At least 1";
      if (!Number.isFinite(p.unitPricePaise) || p.unitPricePaise <= 0) errs[`items.${i}.unitPricePaise`] = "Enter a price";
      if (!Number.isFinite(p.discountPaise)) errs[`items.${i}.discountPaise`] = "Invalid";
      else if (p.discountPaise > p.quantity * p.unitPricePaise) errs[`items.${i}.discountPaise`] = "More than the price";
    });
    const paidPaise = status === "partial" ? rupeesToPaise(paid) : undefined;
    if (status === "partial" && totals && (!Number.isFinite(paidPaise!) || paidPaise! <= 0 || paidPaise! >= totals.totalPaise)) errs.paidPaise = "Enter an amount more than 0 and less than the total.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    const res = await runCommand<Issued>("createInvoice", {
      customerName: customerName.trim(),
      customerPhone: customerPhone.replace(/[\s-]/g, ""),
      items: parsed,
      gstRateBps: gst,
      paymentStatus: status,
      paidPaise,
      paymentMethod: status === "unpaid" ? undefined : method,
      serviceId: serviceId || undefined,
      notes: notes.trim() || undefined,
      clientRequestId: requestId,
    });
    setBusy(false);
    if (!res.ok) {
      const fe: Record<string, string> = {};
      for (const [k, v] of Object.entries(res.error.fieldErrors ?? {})) fe[k] = v[0] ?? "";
      setErrors(fe);
      toast.error(res.error.message);
      return;
    }
    setIssued(res.data);
    toast.success(`Invoice ${res.data.code} created`);
  }

  if (profile && !allowed) {
    return <PortalPage title="New invoice"><p className="text-sm text-muted-foreground">You do not have permission to create invoices. Ask the admin to give you “Create invoices”.</p></PortalPage>;
  }

  return (
    <PortalPage title="New invoice" description="Bill products or accessories. Totals and the invoice number are calculated by the system." actions={<Button asChild variant="outline"><Link href={historyHref}><ReceiptIcon /> Invoice history</Link></Button>}>
      {issued ? (
        <InvoiceIssuedPanel issued={issued} onNew={reset} historyHref={historyHref} />
      ) : (
        <form onSubmit={submit} className="space-y-6" noValidate data-testid="invoice-form">
          <section className="liquid-card space-y-4 rounded-2xl p-5">
            <h2 className="font-semibold">Customer</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Customer name *" error={errors.customerName}><Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} autoComplete="off" data-testid="invoice-customer-name" /></Field>
              <Field label="Mobile number *" error={errors.customerPhone}><Input inputMode="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="98765 43210" data-testid="invoice-customer-phone" /></Field>
            </div>
          </section>

          <section className="liquid-card space-y-4 rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">Products</h2>
              <Button type="button" variant="outline" size="sm" onClick={() => setItems((xs) => [...xs, blankItem()])} disabled={items.length >= 50} data-testid="invoice-add-item"><PlusIcon /> Add product</Button>
            </div>
            {errors.items ? <p className="text-xs text-destructive">{errors.items}</p> : null}
            <div className="space-y-4">
              {items.map((r, i) => {
                const p = parsed[i]!;
                const line = Number.isFinite(p.unitPricePaise) && Number.isFinite(p.discountPaise) && p.quantity >= 1 ? p.quantity * p.unitPricePaise - p.discountPaise : null;
                return (
                  <div key={r.key} className="rounded-xl border border-border p-4" data-testid={`invoice-item-${i}`}>
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-sm font-medium text-muted-foreground">Product {i + 1}</span>
                      <div className="flex items-center gap-3 text-sm">
                        {line !== null && line >= 0 ? <Money paise={line} className="font-semibold" /> : null}
                        {items.length > 1 ? <Button type="button" variant="ghost" size="sm" aria-label={`Remove product ${i + 1}`} onClick={() => setItems((xs) => xs.filter((x) => x.key !== r.key))}><Trash2Icon /></Button> : null}
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-6">
                      <Field className="sm:col-span-3" label="Product name *" error={errors[`items.${i}.productName`]}><Input value={r.productName} onChange={(e) => setItem(r.key, { productName: e.target.value })} placeholder="e.g. Laptop charger 65W" /></Field>
                      <Field className="sm:col-span-3" label="Brand *" error={errors[`items.${i}.brand`]}>
                        <Input list="invoice-brands" value={r.brand} onChange={(e) => setItem(r.key, { brand: e.target.value })} placeholder="e.g. Dell" />
                      </Field>
                      <Field className="sm:col-span-2" label="Model (optional)"><Input value={r.model} onChange={(e) => setItem(r.key, { model: e.target.value })} /></Field>
                      <Field className="sm:col-span-1" label="Qty" error={errors[`items.${i}.quantity`]}><Input inputMode="numeric" value={r.quantity} onChange={(e) => setItem(r.key, { quantity: e.target.value.replace(/\D/g, "") })} /></Field>
                      <Field className="sm:col-span-2" label="Unit price (₹) *" error={errors[`items.${i}.unitPricePaise`]}><Input inputMode="decimal" value={r.unitPrice} onChange={(e) => setItem(r.key, { unitPrice: e.target.value })} placeholder="0.00" /></Field>
                      <Field className="sm:col-span-1" label="Discount (₹)" error={errors[`items.${i}.discountPaise`]}><Input inputMode="decimal" value={r.discount} onChange={(e) => setItem(r.key, { discount: e.target.value })} placeholder="0" /></Field>
                    </div>
                  </div>
                );
              })}
            </div>
            <datalist id="invoice-brands">{LAPTOP_BRANDS.map((b) => <option key={b} value={b} />)}</datalist>
          </section>

          <section className="liquid-card space-y-4 rounded-2xl p-5">
            <h2 className="font-semibold">Tax &amp; payment</h2>
            <PaymentFields gst={gst} setGst={setGst} status={status} setStatus={setStatus} paid={paid} setPaid={setPaid} method={method} setMethod={setMethod} totalPaise={totals?.totalPaise ?? 0} errors={errors} />
            <Field label="Notes (optional)"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} /></Field>
            <TotalsBox totals={totals} />
          </section>

          <div className="flex justify-end">
            <Button type="submit" size="lg" disabled={busy} data-testid="invoice-submit">{busy ? <Loader2Icon className="animate-spin" /> : <ReceiptIcon />} Create invoice</Button>
          </div>
        </form>
      )}
    </PortalPage>
  );
}

/* ------------------------------ invoice history ----------------------------- */

interface InvoiceRow {
  id: string; code: string; kind: "manual" | "refurbished_sale"; status: "issued" | "cancelled"; customerName: string; customerPhone: string; itemCount: number; firstItem: string;
  totalPaise: number; paidPaise: number; balancePaise: number; paymentStatus: InvoicePaymentStatus; repairId: string | null; saleCode: string | null; createdBy: string; issuedAtMs: number; shareToken: string;
  whatsappDelivery?: WhatsAppDeliveryState | null;
}

function useCommandList<T>(command: string, pick: (d: never) => T[], enabled: boolean) {
  const [rows, setRows] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [extra, setExtra] = useState<Record<string, unknown>>({});
  const load = useCallback(async () => {
    if (!enabled) return;
    const res = await runCommand<never>(command, {});
    if (res.ok) { setError(null); setRows(pick(res.data)); setExtra(res.data as Record<string, unknown>); } else setError(res.error.message);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pick is a stable selector
  }, [command, enabled]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the server responds (async), not synchronously
    void load();
  }, [load]);
  return { rows, error, reload: load, extra };
}

function UpdatePaymentDialog({ row, onDone }: { row: InvoiceRow; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<InvoicePaymentStatus>(row.paymentStatus);
  const [paid, setPaid] = useState(row.paymentStatus === "partial" ? (row.paidPaise / 100).toFixed(2) : "");
  const [method, setMethod] = useState("cash");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  async function save() {
    const paidPaise = status === "partial" ? rupeesToPaise(paid) : undefined;
    if (status === "partial" && (!Number.isFinite(paidPaise!) || paidPaise! <= 0 || paidPaise! >= row.totalPaise)) { setErrors({ paidPaise: "Enter an amount more than 0 and less than the total." }); return; }
    setBusy(true);
    const res = await runCommand("updateInvoicePayment", { invoiceId: row.id, paymentStatus: status, paidPaise, paymentMethod: status === "unpaid" ? undefined : method });
    setBusy(false);
    if (!res.ok) { toast.error(res.error.message); return; }
    toast.success("Payment updated");
    setOpen(false);
    onDone();
  }
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)} data-testid={`invoice-pay-${row.id}`}>Payment</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Update payment · {row.code}</DialogTitle><DialogDescription>Total <Money paise={row.totalPaise} /></DialogDescription></DialogHeader>
          <PaymentFields gst={0} setGst={() => undefined} status={status} setStatus={setStatus} paid={paid} setPaid={setPaid} method={method} setMethod={setMethod} totalPaise={row.totalPaise} errors={errors} />
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setOpen(false)}>Close</Button><Button onClick={save} disabled={busy}>{busy ? <Loader2Icon className="animate-spin" /> : null} Save</Button></div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ReasonDialog({ label, title, command, input, onDone, testId }: { label: ReactNode; title: string; command: string; input: Record<string, unknown>; onDone: () => void; testId?: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    if (reason.trim().length < 3) { toast.error("Please give a reason."); return; }
    setBusy(true);
    const res = await runCommand(command, { ...input, reason: reason.trim() });
    setBusy(false);
    if (!res.ok) { toast.error(res.error.message); return; }
    toast.success("Cancelled");
    setOpen(false);
    onDone();
  }
  return (
    <>
      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setOpen(true)} data-testid={testId}>{label}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>This is kept in the records and the activity log.</DialogDescription></DialogHeader>
          <Field label="Reason *"><Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></Field>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setOpen(false)}>Keep</Button><Button variant="destructive" onClick={go} disabled={busy}>{busy ? <Loader2Icon className="animate-spin" /> : <XCircleIcon />} Cancel it</Button></div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function InvoiceHistory({ newHref, embedded = false }: { newHref: string; embedded?: boolean }) {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const allowed = isAdmin || (profile?.role === "staff" && (profile.permissions.includes("invoices.create" as never) || profile.permissions.includes("invoices.view" as never)));
  const canCreate = isAdmin || (profile?.role === "staff" && profile.permissions.includes("invoices.create" as never));
  const { rows, error, reload, extra } = useCommandList<InvoiceRow>("listInvoices", (d: { invoices: InvoiceRow[] }) => d.invoices, !!allowed);
  const [q, setQ] = useState("");
  const filtered = (rows ?? []).filter((r) => `${r.code} ${r.customerName} ${r.customerPhone} ${r.firstItem} ${r.saleCode ?? ""}`.toLowerCase().includes(q.toLowerCase()));

  const body = !profile ? null : !allowed ? (
    <p className="text-sm text-muted-foreground">You do not have permission to see invoices.</p>
  ) : (
    <div className="space-y-3" data-testid="invoice-history">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="max-w-xs" placeholder="Search invoice, customer, mobile…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search invoices" />
        <Button variant="ghost" size="sm" onClick={() => void reload()}><RefreshCwIcon /> Refresh</Button>
        {extra.scope === "mine" ? <span className="text-xs text-muted-foreground">Showing invoices you created.</span> : null}
      </div>
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      {rows === null && !error ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2Icon className="size-4 animate-spin" /> Loading…</p> : null}
      {rows && !filtered.length ? <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{rows.length ? "No invoices match your search." : "No invoices yet."}</p> : null}
      {filtered.length ? (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className="px-3 py-2">Invoice</th><th className="px-3 py-2">Customer</th><th className="px-3 py-2">Items</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2">Payment</th><th className="px-3 py-2">WhatsApp</th><th className="px-3 py-2">Date</th><th className="px-3 py-2">Actions</th></tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className={cn("border-t border-border align-top", r.status === "cancelled" && "opacity-60")} data-testid={`invoice-row-${r.id}`}>
                  <td className="px-3 py-2"><p className="font-mono text-xs">{r.code}</p>{r.status === "cancelled" ? <Badge tone="danger">Cancelled</Badge> : r.kind === "refurbished_sale" ? <span className="text-xs text-muted-foreground">Laptop sale {r.saleCode}</span> : null}</td>
                  <td className="px-3 py-2"><p className="font-medium">{r.customerName}</p><p className="text-xs text-muted-foreground">{r.customerPhone}</p></td>
                  <td className="px-3 py-2">{r.firstItem}{r.itemCount > 1 ? <span className="text-xs text-muted-foreground"> +{r.itemCount - 1} more</span> : null}</td>
                  <td className="px-3 py-2 text-right"><Money paise={r.totalPaise} />{r.balancePaise > 0 && r.status !== "cancelled" ? <p className="text-xs text-warning">Due <Money paise={r.balancePaise} /></p> : null}</td>
                  <td className="px-3 py-2"><PaymentStatusBadge status={r.paymentStatus} /></td>
                  <td className="px-3 py-2">
                    <div className="space-y-1">
                      <WhatsAppStatusBadge delivery={r.whatsappDelivery} />
                      {r.whatsappDelivery?.status === "failed" && r.whatsappDelivery.lastError ? (
                        <p className="max-w-[200px] truncate text-[11px] text-destructive" title={r.whatsappDelivery.lastError}>{r.whatsappDelivery.lastError}</p>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-xs">{r.issuedAtMs ? new Date(r.issuedAtMs).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—"}<p className="text-muted-foreground">{r.createdBy}</p></td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <Button asChild size="sm" variant="ghost"><a href={`/api/product-invoices/${r.id}?download=1`} aria-label={`Download ${r.code}`}><FileDownIcon /></a></Button>
                      <Button asChild size="sm" variant="ghost"><a href={`/api/product-invoices/${r.id}`} target="_blank" rel="noreferrer" aria-label={`Print ${r.code}`}><PrinterIcon /></a></Button>
                      {r.status !== "cancelled" && canCreate ? <RetryWhatsAppButton invoiceId={r.id} delivery={r.whatsappDelivery} label="Retry" onRetried={() => void reload()} /> : null}
                      {r.status !== "cancelled" ? (
                        <Button asChild size="sm" variant="ghost" className="text-[#128C7E]"><a href={invoiceWhatsappHref({ ...r, invoiceId: r.id })} target="_blank" rel="noopener noreferrer" aria-label={`Send ${r.code} on WhatsApp`}><SendIcon /></a></Button>
                      ) : null}
                      {r.status !== "cancelled" && canCreate ? <UpdatePaymentDialog row={r} onDone={() => void reload()} /> : null}
                      {r.status !== "cancelled" && isAdmin && r.kind === "manual" ? <ReasonDialog label="Cancel" title={`Cancel invoice ${r.code}?`} command="cancelInvoice" input={{ invoiceId: r.id }} onDone={() => void reload()} testId={`invoice-cancel-${r.id}`} /> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );

  if (embedded) return body;
  return (
    <PortalPage title="Invoices" description="Invoices for products, accessories and refurbished laptop sales." actions={canCreate ? <Button asChild data-testid="invoice-new"><Link href={newHref}><PlusIcon /> New invoice</Link></Button> : null}>
      {body}
    </PortalPage>
  );
}

/* ---------------------------- refurbished sales ---------------------------- */

export interface SellableListing { id: string; title: string; brand: string; model: string; pricePaise: number; discountPaise?: number | null; warrantyMonths: number; status: string }

function SellLaptopForm({
  listing,
  onClose,
  onSold,
  onBusyChange,
}: {
  listing: SellableListing;
  onClose: () => void;
  onSold?: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const listPrice = listing.pricePaise - (listing.discountPaise ?? 0);
  const [requestId] = useState(newRequestId);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [price, setPrice] = useState(() => (listPrice / 100).toFixed(2));
  const [discount, setDiscount] = useState("");
  const [gst, setGst] = useState(0);
  const [status, setStatus] = useState<InvoicePaymentStatus>("paid");
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState("cash");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<(Issued & { saleCode: string }) | null>(null);

  const pricePaise = rupeesToPaise(price);
  const discountPaise = rupeesToPaise(discount);
  const totals = useMemo(() => {
    try {
      return Number.isFinite(pricePaise) && Number.isFinite(discountPaise) && pricePaise > 0 && discountPaise < pricePaise
        ? computeInvoiceTotals([{ productName: listing.title, brand: listing.brand, model: listing.model, quantity: 1, unitPricePaise: pricePaise, discountPaise }], gst)
        : null;
    } catch {
      return null;
    }
  }, [pricePaise, discountPaise, gst, listing]);

  async function sell() {
    const errs: Record<string, string> = {};
    if (customerName.trim().length < 2) errs.customerName = "Enter the customer's name.";
    if (!/^(\+?91)?[6-9]\d{9}$/.test(customerPhone.replace(/[\s-]/g, ""))) errs.customerPhone = "Enter a valid 10-digit mobile number.";
    if (!Number.isFinite(pricePaise) || pricePaise < 100) errs.sellingPricePaise = "Enter the selling price.";
    if (!Number.isFinite(discountPaise) || discountPaise >= pricePaise) errs.discountPaise = "Discount must be less than the selling price.";
    const paidPaise = status === "partial" ? rupeesToPaise(paid) : undefined;
    if (status === "partial" && totals && (!Number.isFinite(paidPaise!) || paidPaise! <= 0 || paidPaise! >= totals.totalPaise)) errs.paidPaise = "Enter an amount more than 0 and less than the total.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    onBusyChange(true);
    const res = await runCommand<{ saleId: string; code: string; invoiceId: string; invoiceCode: string; totalPaise: number; shareToken: string; whatsappDelivery?: WhatsAppDeliveryState | null; duplicate: boolean }>("recordRefurbishedSale", {
      listingId: listing.id, customerName: customerName.trim(), customerPhone: customerPhone.replace(/[\s-]/g, ""), sellingPricePaise: pricePaise, discountPaise,
      gstRateBps: gst, paymentStatus: status, paidPaise, paymentMethod: status === "unpaid" ? undefined : method, notes: notes.trim() || undefined, clientRequestId: requestId,
    });
    setBusy(false);
    onBusyChange(false);
    if (!res.ok) {
      const fe: Record<string, string> = {};
      for (const [k, v] of Object.entries(res.error.fieldErrors ?? {})) fe[k] = v[0] ?? "";
      setErrors(fe);
      toast.error(res.error.message);
      return;
    }
    const d = res.data;
    setIssued({ invoiceId: d.invoiceId, code: d.invoiceCode, totalPaise: d.totalPaise, customerName: customerName.trim(), customerPhone: customerPhone.replace(/[\s-]/g, ""), shareToken: d.shareToken, whatsappDelivery: d.whatsappDelivery ?? null, duplicate: d.duplicate, saleCode: d.code });
    toast.success(`Sold — ${d.code}`);
    onSold?.();
  }

  return (
    <>
      <DialogHeader><DialogTitle>Sell · {listing.title}</DialogTitle><DialogDescription>{listing.brand} {listing.model} · listed at <Money paise={listPrice} /> · {listing.warrantyMonths} month warranty</DialogDescription></DialogHeader>
      {issued ? (
        <InvoiceIssuedPanel issued={issued} title={`Sale ${issued.saleCode} recorded`} onWhatsAppChange={() => onSold?.()} />
      ) : (
        <div className="space-y-4" data-testid="sell-form">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Customer name *" error={errors.customerName}><Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} data-testid="sell-customer-name" /></Field>
            <Field label="Mobile number *" error={errors.customerPhone}><Input inputMode="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} data-testid="sell-customer-phone" /></Field>
            <Field label="Selling price (₹) *" error={errors.sellingPricePaise}><Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} data-testid="sell-price" /></Field>
            <Field label="Discount (₹)" error={errors.discountPaise}><Input inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" data-testid="sell-discount" /></Field>
          </div>
          <PaymentFields gst={gst} setGst={setGst} status={status} setStatus={setStatus} paid={paid} setPaid={setPaid} method={method} setMethod={setMethod} totalPaise={totals?.totalPaise ?? 0} errors={errors} />
          <Field label="Notes (optional)"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} /></Field>
          <TotalsBox totals={totals} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={busy}>Close</Button>
            <Button onClick={sell} disabled={busy} data-testid="sell-submit">{busy ? <Loader2Icon className="animate-spin" /> : null} Record sale &amp; create invoice</Button>
          </div>
        </div>
      )}
    </>
  );
}

export function SellLaptopModal({
  listing,
  onClose,
  onSold,
}: {
  listing: SellableListing | null;
  onClose: () => void;
  onSold?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={!!listing} onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        {listing ? <SellLaptopForm key={listing.id} listing={listing} onClose={onClose} onSold={onSold} onBusyChange={setBusy} /> : null}
      </DialogContent>
    </Dialog>
  );
}

export function SellLaptopDialog({ listing, onSold }: { listing: SellableListing; onSold?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)} data-testid={`refurb-sell-${listing.id}`}>Sell</Button>
      <SellLaptopModal listing={open ? listing : null} onClose={() => setOpen(false)} onSold={onSold} />
    </>
  );
}

interface SaleRow {
  id: string; code: string; status: "completed" | "cancelled"; laptop: { title: string; brand: string; model: string }; customerName: string; customerPhone: string;
  sellingPricePaise: number; discountPaise: number; totalPaise: number; paymentStatus: InvoicePaymentStatus; invoiceId: string; invoiceCode: string; soldBy: { name: string }; soldAtMs: number; shareToken: string;
  whatsappDelivery?: WhatsAppDeliveryState | null;
}

export function RefurbishedSalesHistory({ reloadKey = 0 }: { reloadKey?: number }) {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const canSell = isAdmin || (profile?.role === "staff" && profile.permissions.includes("sales.create" as never));
  const allowed = isAdmin || (profile?.role === "staff" && (profile.permissions.includes("sales.view" as never) || profile.permissions.includes("sales.create" as never)));
  const { rows, error, reload } = useCommandList<SaleRow>("listRefurbishedSales", (d: { sales: SaleRow[] }) => d.sales, !!allowed);
  useEffect(() => { if (reloadKey) void reload(); }, [reloadKey, reload]);
  if (!allowed) return <p className="text-sm text-muted-foreground">You do not have permission to see sales.</p>;
  const done = (rows ?? []).filter((r) => r.status === "completed");
  return (
    <div className="space-y-3" data-testid="sales-history">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>{done.length} sold · total <Money paise={done.reduce((s, r) => s + r.totalPaise, 0)} className="font-semibold" /></span>
        <Button variant="ghost" size="sm" onClick={() => void reload()}><RefreshCwIcon /> Refresh</Button>
      </div>
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      {rows === null && !error ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2Icon className="size-4 animate-spin" /> Loading…</p> : null}
      {rows && !rows.length ? <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No laptops sold yet.</p> : null}
      {rows?.length ? (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2">Sale</th><th className="px-3 py-2">Laptop</th><th className="px-3 py-2">Customer</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2">Payment</th><th className="px-3 py-2">WhatsApp</th><th className="px-3 py-2">Date</th><th className="px-3 py-2">Actions</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={cn("border-t border-border align-top", r.status === "cancelled" && "opacity-60")} data-testid={`sale-row-${r.id}`}>
                  <td className="px-3 py-2"><p className="font-mono text-xs">{r.code}</p><p className="font-mono text-xs text-muted-foreground">{r.invoiceCode}</p>{r.status === "cancelled" ? <Badge tone="danger">Cancelled</Badge> : null}</td>
                  <td className="px-3 py-2"><p className="font-medium">{r.laptop.title}</p><p className="text-xs text-muted-foreground">{r.laptop.brand} {r.laptop.model}</p></td>
                  <td className="px-3 py-2"><p>{r.customerName}</p><p className="text-xs text-muted-foreground">{r.customerPhone}</p></td>
                  <td className="px-3 py-2 text-right"><Money paise={r.totalPaise} />{r.discountPaise ? <p className="text-xs text-muted-foreground">incl. <Money paise={r.discountPaise} /> off</p> : null}</td>
                  <td className="px-3 py-2"><PaymentStatusBadge status={r.paymentStatus} /></td>
                  <td className="px-3 py-2"><WhatsAppStatusBadge delivery={r.whatsappDelivery} /></td>
                  <td className="px-3 py-2 text-xs whitespace-nowrap">{r.soldAtMs ? new Date(r.soldAtMs).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—"}<p className="text-muted-foreground">{r.soldBy?.name}</p></td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <Button asChild size="sm" variant="ghost"><a href={`/api/product-invoices/${r.invoiceId}`} target="_blank" rel="noreferrer" aria-label={`Invoice ${r.invoiceCode}`}><FileDownIcon /></a></Button>
                      {r.status === "completed" && canSell ? <RetryWhatsAppButton invoiceId={r.invoiceId} delivery={r.whatsappDelivery} label="Retry" onRetried={() => void reload()} /> : null}
                      {r.status === "completed" && r.shareToken ? <Button asChild size="sm" variant="ghost" className="text-[#128C7E]"><a href={invoiceWhatsappHref({ customerName: r.customerName, customerPhone: r.customerPhone, code: r.invoiceCode, totalPaise: r.totalPaise, invoiceId: r.invoiceId, shareToken: r.shareToken })} target="_blank" rel="noopener noreferrer" aria-label="Send invoice on WhatsApp"><SendIcon /></a></Button> : null}
                      {r.status === "completed" && isAdmin ? <ReasonDialog label="Cancel sale" title={`Cancel sale ${r.code}?`} command="cancelRefurbishedSale" input={{ saleId: r.id }} onDone={() => void reload()} testId={`sale-cancel-${r.id}`} /> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
