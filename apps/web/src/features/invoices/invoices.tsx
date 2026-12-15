"use client";

import { computeInvoiceTotals, GST_RATES_BPS, type InvoiceItemLine, type InvoicePaymentStatus } from "@lsc/business-rules";
import { LAPTOP_BRANDS, PAYMENT_METHODS } from "@lsc/constants";
import {
  CheckCircle2Icon,
  EyeIcon,
  FileDownIcon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  PrinterIcon,
  ReceiptIcon,
  RefreshCwIcon,
  SendIcon,
  Trash2Icon,
  XCircleIcon,
} from "lucide-react";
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
import { CustomerPhoneWithActions } from "@/features/customers/customer-contact-actions";
import { CustomerPicker, type PickedCustomer } from "@/features/customers/customer-picker";
import { WhatsAppGlyph } from "@/features/repairs/whatsapp";
import { newRequestId, runCommand } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { toBusinessDateKey } from "@/lib/utils/format";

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

/** Normalize Indian 10-digit mobile input (accepts +91, 91, leading 0, spaces, hyphens, parentheses). */
export function normalizeIndianMobile(raw: string): string | null {
  const digits = raw.replace(/[\s\-()+]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  if (/^[6-9]\d{9}$/.test(digits)) return digits;
  if (/^0[6-9]\d{9}$/.test(digits)) return digits.slice(1);
  if (/^91[6-9]\d{9}$/.test(digits)) return digits.slice(2);
  return null;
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
    `Thank you for choosing ${o.businessName ?? "Rajesh Laptop Repairs"}.`,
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

/** GST rate (optional), payment status, amount received and method — shared by invoices and laptop sales. */
function PaymentFields({
  gst,
  setGst,
  showGst = true,
  status,
  setStatus,
  paid,
  setPaid,
  method,
  setMethod,
  totalPaise,
  errors,
  idPrefix = "invoice",
}: {
  gst: number;
  setGst: (v: number) => void;
  showGst?: boolean;
  status: InvoicePaymentStatus;
  setStatus: (v: InvoicePaymentStatus) => void;
  paid: string;
  setPaid: (v: string) => void;
  method: string;
  setMethod: (v: string) => void;
  totalPaise: number;
  errors: Record<string, string>;
  idPrefix?: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {showGst ? (
        <Field label="GST (optional)">
          <select className={inputClassName} value={gst} onChange={(e) => setGst(Number(e.target.value))} data-testid={`${idPrefix}-gst`}>
            {GST_RATES_BPS.map((r) => <option key={r} value={r}>{r === 0 ? "No GST" : `${r / 100}% (CGST ${r / 200}% + SGST ${r / 200}%)`}</option>)}
          </select>
        </Field>
      ) : null}
      <Field label="Payment status">
        <select className={inputClassName} value={status} onChange={(e) => setStatus(e.target.value as InvoicePaymentStatus)} data-testid={`${idPrefix}-payment-status`}>
          {(["paid", "partial", "unpaid"] as const).map((s) => <option key={s} value={s}>{PAYMENT_STATUS_LABEL[s]}</option>)}
        </select>
      </Field>
      {status === "partial" ? (
        <Field label="Amount received (₹)" error={errors.paidPaise} hint={totalPaise > 0 ? "Must be more than ₹0 and less than the total" : "Total must be greater than ₹0"}>
          <Input inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="0.00" data-testid={`${idPrefix}-paid`} />
        </Field>
      ) : null}
      {status !== "unpaid" ? (
        <Field label="Payment method">
          <select className={inputClassName} value={method} onChange={(e) => setMethod(e.target.value)} data-testid={`${idPrefix}-method`}>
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

interface Issued {
  invoiceId: string;
  code: string;
  totalPaise: number;
  customerName: string;
  customerPhone: string;
  shareToken: string;
  duplicate?: boolean;
}

interface InvoicePreviewData {
  invoiceId?: string;
  code: string;
  status?: "issued" | "cancelled";
  customerName: string;
  customerPhone: string;
  items: InvoiceItemLine[];
  subtotalPaise: number;
  discountPaise: number;
  taxableValuePaise: number;
  gstRateBps: number;
  cgstPaise: number;
  sgstPaise: number;
  totalPaise: number;
  paymentStatus: InvoicePaymentStatus;
  paidPaise: number;
  balancePaise: number;
  paymentMethod?: string | null;
  notes?: string | null;
  customerAddress?: string | null;
  deviceDetails?: string | null;
  dueDate?: string | null;
  repairId?: string | null;
  saleCode?: string | null;
  issuedAtMs?: number;
  shareToken?: string;
  businessName?: string;
}

function InvoicePreviewDialog({
  preview,
  open,
  onOpenChange,
  onEdit,
}: {
  preview: InvoicePreviewData | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onEdit?: () => void;
}) {
  if (!preview) return null;
  const isSaved = Boolean(preview.invoiceId);
  const dateLabel = preview.issuedAtMs
    ? new Date(preview.issuedAtMs).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="invoice-preview-dialog">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>{isSaved ? `Invoice ${preview.code}` : "Invoice preview"}</span>
            {preview.status === "cancelled" ? <Badge tone="danger">Cancelled</Badge> : <PaymentStatusBadge status={preview.paymentStatus} />}
          </DialogTitle>
          <DialogDescription>
            {preview.businessName ?? "Rajesh Laptop Repairs"} · {dateLabel}
            {preview.repairId ? ` · Repair ${preview.repairId}` : ""}
            {preview.saleCode ? ` · Sale ${preview.saleCode}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 rounded-xl border border-border bg-card p-4 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
            <div>
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Bill to</p>
              <p className="mt-0.5 font-semibold">{preview.customerName || "—"}</p>
              <CustomerPhoneWithActions phone={preview.customerPhone} customerName={preview.customerName} size="sm" className="mt-1" />
              {preview.customerAddress ? <p className="mt-1 max-w-xs text-xs text-muted-foreground">{preview.customerAddress}</p> : null}
              {preview.deviceDetails ? <p className="mt-1 text-xs"><span className="font-medium">Laptop:</span> {preview.deviceDetails}</p> : null}
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <p className="font-mono font-semibold text-foreground">{preview.code}</p>
              <p>{dateLabel}</p>
              {preview.dueDate && preview.paymentStatus !== "paid" ? <p className="font-medium text-warning">Due {new Date(`${preview.dueDate}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p> : null}
              {preview.paymentMethod && preview.paidPaise > 0 ? <p>Method: {PAYMENT_METHOD_LABEL[preview.paymentMethod] ?? preview.paymentMethod}</p> : null}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="border-b border-border text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-1.5 pr-2">Item / Service</th>
                  <th className="px-2 py-1.5 text-right">Qty</th>
                  <th className="px-2 py-1.5 text-right">Rate</th>
                  <th className="px-2 py-1.5 text-right">Disc.</th>
                  <th className="py-1.5 pl-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {preview.items.map((it, idx) => {
                  const sub = [it.brand, it.model].filter(Boolean).join(" · ");
                  return (
                    <tr key={`${it.productName}-${idx}`}>
                      <td className="py-2 pr-2">
                        <p className="font-medium">{it.productName}</p>
                        {sub ? <p className="text-xs text-muted-foreground">{sub}</p> : null}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{it.quantity}</td>
                      <td className="px-2 py-2 text-right"><Money paise={it.unitPricePaise} /></td>
                      <td className="px-2 py-2 text-right text-muted-foreground">{it.discountPaise > 0 ? <Money paise={-it.discountPaise} /> : "—"}</td>
                      <td className="py-2 pl-2 text-right font-medium"><Money paise={it.amountPaise} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="ml-auto max-w-xs space-y-1.5 border-t border-border pt-3 text-sm">
            <div className="flex justify-between gap-4"><span className="text-muted-foreground">Subtotal</span><Money paise={preview.subtotalPaise} /></div>
            {preview.discountPaise > 0 ? <div className="flex justify-between gap-4"><span className="text-muted-foreground">Discount</span><Money paise={-preview.discountPaise} /></div> : null}
            {preview.gstRateBps > 0 ? (
              <>
                <div className="flex justify-between gap-4"><span className="text-muted-foreground">Taxable value</span><Money paise={preview.taxableValuePaise} /></div>
                <div className="flex justify-between gap-4"><span className="text-muted-foreground">CGST ({preview.gstRateBps / 200}%)</span><Money paise={preview.cgstPaise} /></div>
                <div className="flex justify-between gap-4"><span className="text-muted-foreground">SGST ({preview.gstRateBps / 200}%)</span><Money paise={preview.sgstPaise} /></div>
              </>
            ) : null}
            <div className="flex justify-between gap-4 border-t border-border pt-1.5 text-base font-bold"><span>Total</span><Money paise={preview.totalPaise} /></div>
            <div className="flex justify-between gap-4 text-xs"><span className="text-muted-foreground">Paid</span><Money paise={preview.paidPaise} /></div>
            {preview.balancePaise > 0 ? <div className="flex justify-between gap-4 text-xs font-semibold text-warning"><span>Balance due</span><Money paise={preview.balancePaise} /></div> : null}
          </div>

          {preview.notes ? (
            <div className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">Notes</p>
              <p className="mt-0.5 whitespace-pre-wrap">{preview.notes}</p>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {isSaved && preview.invoiceId ? (
            <>
              {onEdit ? (
                <Button variant="outline" size="sm" onClick={() => { onOpenChange(false); onEdit(); }}>
                  <PencilIcon /> Edit
                </Button>
              ) : null}
              <Button asChild variant="outline" size="sm">
                <a href={`/api/product-invoices/${preview.invoiceId}?download=1`}><FileDownIcon /> Download PDF</a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <a href={`/api/product-invoices/${preview.invoiceId}`} target="_blank" rel="noreferrer"><PrinterIcon /> Print PDF</a>
              </Button>
              {preview.status !== "cancelled" && preview.shareToken ? (
                <Button asChild size="sm" className="bg-[#25D366] text-white hover:bg-[#1ebe5a]">
                  <a href={invoiceWhatsappHref({ customerName: preview.customerName, customerPhone: preview.customerPhone, code: preview.code, totalPaise: preview.totalPaise, invoiceId: preview.invoiceId, shareToken: preview.shareToken, businessName: preview.businessName })} target="_blank" rel="noopener noreferrer">
                    <WhatsAppGlyph className="size-4" /> Share on WhatsApp Business
                  </a>
                </Button>
              ) : null}
            </>
          ) : null}
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Close</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Shown after an invoice is created: send on WhatsApp (Click-to-Chat), preview, download and print. */
export function InvoiceIssuedPanel({
  issued,
  onNew,
  historyHref,
  title = "Invoice created",
  previewData,
}: {
  issued: Issued;
  onNew?: () => void;
  historyHref?: string;
  title?: string;
  previewData?: InvoicePreviewData | null;
}) {
  const pdf = `/api/product-invoices/${issued.invoiceId}`;
  const [previewOpen, setPreviewOpen] = useState(false);

  return (
    <div className="space-y-4 rounded-2xl border border-success/30 bg-success-soft/40 p-5" data-testid="invoice-issued">
      <div className="flex items-start gap-3">
        <CheckCircle2Icon className="mt-0.5 size-6 shrink-0 text-success" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-lg font-semibold">{title}{issued.duplicate ? " (already saved)" : ""}</p>
          </div>
          <p className="text-sm text-muted-foreground"><span className="font-mono">{issued.code}</span> · {issued.customerName} · <Money paise={issued.totalPaise} /></p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button asChild className="bg-[#25D366] text-white hover:bg-[#1ebe5a]" data-testid="invoice-whatsapp">
          <a href={invoiceWhatsappHref(issued)} target="_blank" rel="noopener noreferrer"><WhatsAppGlyph className="size-4" /> Send on WhatsApp Business</a>
        </Button>
        {previewData ? (
          <Button type="button" variant="outline" onClick={() => setPreviewOpen(true)} data-testid="invoice-issued-preview">
            <EyeIcon /> Preview
          </Button>
        ) : null}
        <Button asChild variant="outline"><a href={`${pdf}?download=1`} data-testid="invoice-download"><FileDownIcon /> Download</a></Button>
        <Button asChild variant="outline"><a href={pdf} target="_blank" rel="noreferrer" data-testid="invoice-print"><PrinterIcon /> Print</a></Button>
        {onNew ? <Button variant="ghost" onClick={onNew}><PlusIcon /> New invoice</Button> : null}
        {historyHref ? <Button asChild variant="ghost"><Link href={historyHref}><ReceiptIcon /> Invoice history</Link></Button> : null}
      </div>

      {previewData ? <InvoicePreviewDialog preview={previewData} open={previewOpen} onOpenChange={setPreviewOpen} /> : null}
    </div>
  );
}

/* ------------------------------ shared invoice validation ----------------------------- */

interface ItemRow {
  key: string;
  productName: string;
  brand: string;
  model: string;
  quantity: string;
  unitPrice: string;
  discount: string;
  itemType: "service" | "part" | "product";
}

const blankItem = (prefill?: Partial<Omit<ItemRow, "key">>): ItemRow => ({
  key: newRequestId(),
  productName: prefill?.productName ?? "",
  brand: prefill?.brand ?? "",
  model: prefill?.model ?? "",
  quantity: prefill?.quantity ?? "1",
  unitPrice: prefill?.unitPrice ?? "",
  discount: prefill?.discount ?? "",
  itemType: prefill?.itemType ?? "product",
});

function parseItemRows(items: ItemRow[]) {
  return items.map((r) => ({
    productName: r.productName.trim(),
    brand: r.brand.trim(),
    model: r.model.trim() || null,
    quantity: Number(r.quantity),
    unitPricePaise: rupeesToPaise(r.unitPrice),
    discountPaise: rupeesToPaise(r.discount),
    itemType: r.itemType,
  }));
}

const ITEM_TYPES = [
  { value: "service", label: "Service charge" },
  { value: "part", label: "Spare part" },
  { value: "product", label: "Product" },
] as const;

function ItemTypeField({ value, onChange }: { value: ItemRow["itemType"]; onChange: (v: ItemRow["itemType"]) => void }) {
  return (
    <Field className="sm:col-span-1" label="Type">
      <select className={inputClassName} value={value} onChange={(e) => onChange(e.target.value as ItemRow["itemType"])} data-testid="invoice-item-type">
        {ITEM_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
      </select>
    </Field>
  );
}

/** Customer address, laptop/device details and payment due date — shared by the new and edit forms. */
function InvoiceExtraFields({ address, setAddress, device, setDevice, dueDate, setDueDate, showDue, errors }: { address: string; setAddress: (v: string) => void; device: string; setDevice: (v: string) => void; dueDate: string; setDueDate: (v: string) => void; showDue: boolean; errors: Record<string, string> }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Address (optional)" error={errors.customerAddress} className="sm:col-span-2">
        <Input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} placeholder="House / street, area, city" data-testid="invoice-customer-address" />
      </Field>
      <Field label="Laptop / device details (optional)" error={errors.deviceDetails}>
        <Input value={device} onChange={(e) => setDevice(e.target.value)} maxLength={200} placeholder="e.g. Dell Latitude 5490 · SN 7XK2" data-testid="invoice-device" />
      </Field>
      {showDue ? (
        <Field label="Payment due date (optional)" error={errors.dueDate}>
          <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} data-testid="invoice-due-date" />
        </Field>
      ) : null}
    </div>
  );
}

function validateInvoiceDraft(args: {
  customerName: string;
  customerPhone: string;
  parsed: ReturnType<typeof parseItemRows>;
  totals: ReturnType<typeof computeInvoiceTotals> | null;
  status: InvoicePaymentStatus;
  paid: string;
}): { errors: Record<string, string>; normalizedPhone: string | null; paidPaise: number | undefined } {
  const errs: Record<string, string> = {};
  if (args.customerName.trim().length < 2) errs.customerName = "Enter the customer's name.";
  else if (args.customerName.trim().length > 80) errs.customerName = "Customer name must be 80 characters or fewer.";

  const normalizedPhone = normalizeIndianMobile(args.customerPhone);
  if (!normalizedPhone) errs.customerPhone = "Enter a valid 10-digit mobile number.";

  if (!args.parsed.length) errs.items = "Add at least one item or repair charge.";
  args.parsed.forEach((p, i) => {
    if (!p.productName) errs[`items.${i}.productName`] = "Required";
    else if (p.productName.length > 120) errs[`items.${i}.productName`] = "Max 120 characters";
    if (p.brand.length > 60) errs[`items.${i}.brand`] = "Max 60 characters";
    if (p.model && p.model.length > 80) errs[`items.${i}.model`] = "Max 80 characters";
    if (!Number.isInteger(p.quantity) || p.quantity < 1 || p.quantity > 999) errs[`items.${i}.quantity`] = "Enter 1–999";
    if (!Number.isFinite(p.unitPricePaise) || p.unitPricePaise <= 0) errs[`items.${i}.unitPricePaise`] = "Enter a valid price";
    else if (p.unitPricePaise > 1_000_000_000) errs[`items.${i}.unitPricePaise`] = "Amount is too large";
    if (!Number.isFinite(p.discountPaise) || p.discountPaise < 0) errs[`items.${i}.discountPaise`] = "Enter a valid discount";
    else if (Number.isFinite(p.unitPricePaise) && p.quantity >= 1 && p.discountPaise > p.quantity * p.unitPricePaise) {
      errs[`items.${i}.discountPaise`] = "More than the price";
    }
  });

  const paidPaise = args.status === "partial" ? rupeesToPaise(args.paid) : undefined;
  if (args.status === "partial" && args.totals) {
    if (args.totals.totalPaise <= 0) {
      errs.paidPaise = "Partial payment requires a total greater than ₹0.";
    } else if (!Number.isFinite(paidPaise!) || paidPaise! <= 0 || paidPaise! >= args.totals.totalPaise) {
      errs.paidPaise = "Enter an amount more than 0 and less than the total.";
    }
  }
  return { errors: errs, normalizedPhone, paidPaise };
}

/* ------------------------------ invoice builder ----------------------------- */

export function InvoiceBuilderPage({ historyHref }: { historyHref: string }) {
  const { profile } = useAuth();
  const searchParams = useSearchParams();
  const allowed = profile?.role === "admin" || (profile?.role === "staff" && profile.permissions.includes("invoices.create" as never));
  const [requestId, setRequestId] = useState(newRequestId);
  const [customerName, setCustomerName] = useState(() => searchParams?.get("customerName") ?? "");
  const [customerPhone, setCustomerPhone] = useState(() => searchParams?.get("customerPhone") ?? "");
  const [pickedCustomer, setPickedCustomer] = useState<PickedCustomer | null>(null);
  const [serviceId, setServiceId] = useState(() => searchParams?.get("serviceId") ?? "");
  const [items, setItems] = useState<ItemRow[]>(() => {
    const item = searchParams?.get("item") ?? "";
    const brand = searchParams?.get("brand") ?? "";
    const model = searchParams?.get("model") ?? "";
    const amount = searchParams?.get("amount") ?? "";
    if (item || brand || model || amount) {
      return [blankItem({ productName: item, brand, model, unitPrice: amount })];
    }
    return [blankItem()];
  });
  const [gst, setGst] = useState(0);
  const [status, setStatus] = useState<InvoicePaymentStatus>("paid");
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState<string>("cash");
  const [notes, setNotes] = useState("");
  const [address, setAddress] = useState(() => searchParams?.get("customerAddress") ?? "");
  const [device, setDevice] = useState(() => searchParams?.get("device") ?? "");
  const [dueDate, setDueDate] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [issuedPreview, setIssuedPreview] = useState<InvoicePreviewData | null>(null);
  const [draftPreviewOpen, setDraftPreviewOpen] = useState(false);

  const parsed = useMemo(() => parseItemRows(items), [items]);
  const totals = useMemo(() => {
    try {
      const ok = parsed.every((p) => Number.isInteger(p.quantity) && p.quantity >= 1 && Number.isFinite(p.unitPricePaise) && Number.isFinite(p.discountPaise) && p.discountPaise <= p.quantity * p.unitPricePaise);
      return ok ? computeInvoiceTotals(parsed, gst) : null;
    } catch {
      return null;
    }
  }, [parsed, gst]);

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const setItem = (key: string, idx: number, patch: Partial<ItemRow>) => {
    setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
    for (const field of Object.keys(patch)) {
      const mapped = field === "unitPrice" ? "unitPricePaise" : field === "discount" ? "discountPaise" : field;
      clearError(`items.${idx}.${mapped}`);
    }
  };

  const reset = () => {
    setRequestId(newRequestId());
    setCustomerName("");
    setCustomerPhone("");
    setPickedCustomer(null);
    setServiceId("");
    setItems([blankItem()]);
    setGst(0);
    setStatus("paid");
    setPaid("");
    setMethod("cash");
    setNotes("");
    setAddress("");
    setDevice("");
    setDueDate("");
    setErrors({});
    setIssued(null);
    setIssuedPreview(null);
  };

  const draftPreview = useMemo<InvoicePreviewData | null>(() => {
    if (!totals) return null;
    const paidPaise = status === "paid" ? totals.totalPaise : status === "unpaid" ? 0 : Math.max(0, Math.min(totals.totalPaise, Number.isFinite(rupeesToPaise(paid)) ? rupeesToPaise(paid) : 0));
    return {
      code: "DRAFT PREVIEW",
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      items: totals.items,
      subtotalPaise: totals.subtotalPaise,
      discountPaise: totals.discountPaise,
      taxableValuePaise: totals.taxableValuePaise,
      gstRateBps: totals.gstRateBps,
      cgstPaise: totals.cgstPaise,
      sgstPaise: totals.sgstPaise,
      totalPaise: totals.totalPaise,
      paymentStatus: status,
      paidPaise,
      balancePaise: Math.max(0, totals.totalPaise - paidPaise),
      paymentMethod: status === "unpaid" ? null : method,
      notes: notes.trim() || null,
      customerAddress: address.trim() || null,
      deviceDetails: device.trim() || null,
      dueDate: status !== "paid" && dueDate ? dueDate : null,
    };
  }, [totals, status, paid, customerName, customerPhone, method, notes, address, device, dueDate]);

  function openDraftPreview() {
    const check = validateInvoiceDraft({ customerName, customerPhone, parsed, totals, status, paid });
    setErrors(check.errors);
    if (Object.keys(check.errors).length || !draftPreview) {
      toast.error("Please fix the highlighted fields before previewing.");
      return;
    }
    setDraftPreviewOpen(true);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const check = validateInvoiceDraft({ customerName, customerPhone, parsed, totals, status, paid });
    setErrors(check.errors);
    if (Object.keys(check.errors).length || !check.normalizedPhone) return;
    setBusy(true);
    const res = await runCommand<Issued>("createInvoice", {
      customerName: customerName.trim(),
      customerPhone: check.normalizedPhone,
      items: parsed,
      gstRateBps: gst,
      paymentStatus: status,
      paidPaise: check.paidPaise,
      paymentMethod: status === "unpaid" ? undefined : method,
      serviceId: serviceId || undefined,
      notes: notes.trim() || undefined,
      customerAddress: address.trim() || undefined,
      deviceDetails: device.trim() || undefined,
      dueDate: status !== "paid" && dueDate ? dueDate : undefined,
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
    if (totals) {
      const finalPaid = status === "paid" ? totals.totalPaise : status === "unpaid" ? 0 : (check.paidPaise ?? 0);
      setIssuedPreview({
        invoiceId: res.data.invoiceId,
        code: res.data.code,
        status: "issued",
        customerName: res.data.customerName,
        customerPhone: res.data.customerPhone,
        items: totals.items,
        subtotalPaise: totals.subtotalPaise,
        discountPaise: totals.discountPaise,
        taxableValuePaise: totals.taxableValuePaise,
        gstRateBps: totals.gstRateBps,
        cgstPaise: totals.cgstPaise,
        sgstPaise: totals.sgstPaise,
        totalPaise: res.data.totalPaise,
        paymentStatus: status,
        paidPaise: finalPaid,
        balancePaise: Math.max(0, res.data.totalPaise - finalPaid),
        paymentMethod: status === "unpaid" ? null : method,
        notes: notes.trim() || null,
        customerAddress: address.trim() || null,
        deviceDetails: device.trim() || null,
        dueDate: status !== "paid" && dueDate ? dueDate : null,
        shareToken: res.data.shareToken,
      });
    }
    toast.success(`Invoice ${res.data.code} created`);
  }

  if (profile && !allowed) {
    return <PortalPage title="New invoice"><p className="text-sm text-muted-foreground">You do not have permission to create invoices. Ask the admin to give you “Create invoices”.</p></PortalPage>;
  }

  return (
    <PortalPage
      title="New invoice"
      description="Create an optional invoice for laptop repairs, products, or accessories. Totals and invoice numbers are calculated automatically."
      actions={<Button asChild variant="outline"><Link href={historyHref}><ReceiptIcon /> Invoice history</Link></Button>}
    >
      {issued ? (
        <InvoiceIssuedPanel issued={issued} onNew={reset} historyHref={historyHref} previewData={issuedPreview} />
      ) : (
        <form onSubmit={submit} className="space-y-6" noValidate data-testid="invoice-form">
          {serviceId ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary-soft/40 px-4 py-2.5 text-sm">
              <span>Linked to repair job <span className="font-mono text-xs font-semibold">{serviceId}</span> (optional).</span>
              <Button type="button" variant="ghost" size="sm" onClick={() => setServiceId("")}>Unlink repair</Button>
            </div>
          ) : null}

          <section className="liquid-card space-y-4 rounded-2xl p-5">
            <h2 className="font-semibold">Customer</h2>
            {!serviceId ? (
              <CustomerPicker
                picked={pickedCustomer}
                onPick={(c) => {
                  setPickedCustomer(c);
                  if (c) { setCustomerName(c.name); setCustomerPhone(c.phone.replace(/^\+91/, "")); clearError("customerName"); clearError("customerPhone"); }
                }}
              />
            ) : null}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Customer name *" error={errors.customerName}>
                <Input
                  value={customerName}
                  onChange={(e) => { setCustomerName(e.target.value); clearError("customerName"); }}
                  autoComplete="off"
                  data-testid="invoice-customer-name"
                />
              </Field>
              <Field label="Mobile number *" error={errors.customerPhone}>
                <Input
                  inputMode="tel"
                  value={customerPhone}
                  onChange={(e) => { setCustomerPhone(e.target.value); clearError("customerPhone"); }}
                  placeholder="98765 43210"
                  data-testid="invoice-customer-phone"
                />
              </Field>
            </div>
            <InvoiceExtraFields address={address} setAddress={setAddress} device={device} setDevice={setDevice} dueDate={dueDate} setDueDate={setDueDate} showDue={status !== "paid"} errors={errors} />
          </section>

          <section className="liquid-card space-y-4 rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-semibold">Items &amp; repair charges</h2>
                <p className="text-xs text-muted-foreground">Brand, model, and discount are optional.</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setItems((xs) => [...xs, blankItem()])} disabled={items.length >= 50} data-testid="invoice-add-item"><PlusIcon /> Add item</Button>
            </div>
            {errors.items ? <p className="text-xs text-destructive" role="alert">{errors.items}</p> : null}
            <div className="space-y-4">
              {items.map((r, i) => {
                const p = parsed[i]!;
                const line = Number.isFinite(p.unitPricePaise) && Number.isFinite(p.discountPaise) && p.quantity >= 1 ? p.quantity * p.unitPricePaise - p.discountPaise : null;
                return (
                  <div key={r.key} className="rounded-xl border border-border p-4" data-testid={`invoice-item-${i}`}>
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-sm font-medium text-muted-foreground">Item {i + 1}</span>
                      <div className="flex items-center gap-3 text-sm">
                        {line !== null && line >= 0 ? <Money paise={line} className="font-semibold" /> : null}
                        {items.length > 1 ? <Button type="button" variant="ghost" size="sm" aria-label={`Remove item ${i + 1}`} onClick={() => setItems((xs) => xs.filter((x) => x.key !== r.key))}><Trash2Icon /></Button> : null}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
                      <Field className="sm:col-span-3" label="Product name / repair charge *" error={errors[`items.${i}.productName`]}>
                        <Input value={r.productName} onChange={(e) => setItem(r.key, i, { productName: e.target.value })} placeholder="e.g. Screen replacement or Laptop charger 65W" />
                      </Field>
                      <ItemTypeField value={r.itemType} onChange={(v) => setItem(r.key, i, { itemType: v })} />
                      <Field className="sm:col-span-2" label="Brand (optional)" error={errors[`items.${i}.brand`]}>
                        <Input list="invoice-brands" value={r.brand} onChange={(e) => setItem(r.key, i, { brand: e.target.value })} placeholder="e.g. Dell, HP, Lenovo" />
                      </Field>
                      <Field className="sm:col-span-2" label="Model (optional)" error={errors[`items.${i}.model`]}>
                        <Input value={r.model} onChange={(e) => setItem(r.key, i, { model: e.target.value })} placeholder="e.g. Inspiron 15" />
                      </Field>
                      <Field className="sm:col-span-1" label="Qty" error={errors[`items.${i}.quantity`]}>
                        <Input inputMode="numeric" value={r.quantity} onChange={(e) => setItem(r.key, i, { quantity: e.target.value.replace(/\D/g, "") })} />
                      </Field>
                      <Field className="sm:col-span-2" label="Unit price (₹) *" error={errors[`items.${i}.unitPricePaise`]}>
                        <Input inputMode="decimal" value={r.unitPrice} onChange={(e) => setItem(r.key, i, { unitPrice: e.target.value })} placeholder="0.00" />
                      </Field>
                      <Field className="sm:col-span-1" label="Discount (₹)" error={errors[`items.${i}.discountPaise`]}>
                        <Input inputMode="decimal" value={r.discount} onChange={(e) => setItem(r.key, i, { discount: e.target.value })} placeholder="0" />
                      </Field>
                    </div>
                  </div>
                );
              })}
            </div>
            <datalist id="invoice-brands">{LAPTOP_BRANDS.map((b) => <option key={b} value={b} />)}</datalist>
          </section>

          <section className="liquid-card space-y-4 rounded-2xl p-5">
            <h2 className="font-semibold">Tax &amp; payment</h2>
            <PaymentFields
              gst={gst}
              setGst={setGst}
              status={status}
              setStatus={(v) => { setStatus(v); clearError("paidPaise"); }}
              paid={paid}
              setPaid={(v) => { setPaid(v); clearError("paidPaise"); }}
              method={method}
              setMethod={setMethod}
              totalPaise={totals?.totalPaise ?? 0}
              errors={errors}
            />
            <Field label="Notes / warranty (optional)">
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Optional remarks, serial number, or warranty terms" />
            </Field>
            <TotalsBox totals={totals} />
          </section>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="outline" size="lg" onClick={openDraftPreview} data-testid="invoice-preview-draft">
              <EyeIcon /> Preview
            </Button>
            <Button type="submit" size="lg" disabled={busy} data-testid="invoice-submit">
              {busy ? <Loader2Icon className="animate-spin" /> : <ReceiptIcon />} Save invoice
            </Button>
          </div>
        </form>
      )}
      <InvoicePreviewDialog preview={draftPreview} open={draftPreviewOpen} onOpenChange={setDraftPreviewOpen} />
    </PortalPage>
  );
}

/* ------------------------------ invoice history ----------------------------- */

interface InvoiceRow {
  id: string;
  code: string;
  kind: "manual" | "refurbished_sale";
  status: "issued" | "cancelled";
  customerName: string;
  customerPhone: string;
  customerAddress?: string | null;
  deviceDetails?: string | null;
  dueDate?: string | null;
  itemCount: number;
  firstItem: string;
  items?: InvoiceItemLine[];
  subtotalPaise?: number;
  discountPaise?: number;
  taxableValuePaise?: number;
  gstRateBps?: number;
  cgstPaise?: number;
  sgstPaise?: number;
  taxPaise?: number;
  totalPaise: number;
  paidPaise: number;
  balancePaise: number;
  paymentStatus: InvoicePaymentStatus;
  paymentMethod?: string | null;
  notes?: string | null;
  serviceId?: string | null;
  repairId: string | null;
  saleCode: string | null;
  warrantyMonths?: number | null;
  cancelledReason?: string | null;
  business?: { businessName?: string | null };
  createdBy: string;
  issuedAtMs: number;
  shareToken: string;
  payments?: { id: string; kind: "advance" | "payment" | "correction" | "earlier"; amountPaise: number; method: string | null; paidAfterPaise: number; note: string | null; byName: string; atMs: number }[];
}

function rowToPreview(r: InvoiceRow): InvoicePreviewData {
  return {
    invoiceId: r.id,
    code: r.code,
    status: r.status,
    customerName: r.customerName,
    customerPhone: r.customerPhone,
    items: r.items?.length
      ? r.items
      : [{ productName: r.firstItem || "Item", brand: "", model: null, quantity: 1, unitPricePaise: r.totalPaise, discountPaise: 0, grossPaise: r.totalPaise, amountPaise: r.totalPaise }],
    subtotalPaise: r.subtotalPaise ?? r.totalPaise,
    discountPaise: r.discountPaise ?? 0,
    taxableValuePaise: r.taxableValuePaise ?? r.totalPaise,
    gstRateBps: r.gstRateBps ?? 0,
    cgstPaise: r.cgstPaise ?? 0,
    sgstPaise: r.sgstPaise ?? 0,
    totalPaise: r.totalPaise,
    paymentStatus: r.paymentStatus,
    paidPaise: r.paidPaise,
    balancePaise: r.balancePaise,
    paymentMethod: r.paymentMethod ?? null,
    notes: r.notes ?? null,
    customerAddress: r.customerAddress ?? null,
    deviceDetails: r.deviceDetails ?? null,
    dueDate: r.dueDate ?? null,
    repairId: r.repairId,
    saleCode: r.saleCode,
    issuedAtMs: r.issuedAtMs,
    shareToken: r.shareToken,
    businessName: r.business?.businessName ?? undefined,
  };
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

function EditInvoiceForm({
  row,
  onCancel,
  onDone,
  onBusyChange,
}: {
  row: InvoiceRow;
  onCancel: () => void;
  onDone: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [customerName, setCustomerName] = useState(() => row.customerName);
  const [customerPhone, setCustomerPhone] = useState(() => row.customerPhone.replace(/^\+91/, ""));
  const [items, setItems] = useState<ItemRow[]>(() =>
    row.items?.length
      ? row.items.map((it) => ({
          key: newRequestId(),
          productName: it.productName,
          brand: it.brand ?? "",
          model: it.model ?? "",
          quantity: String(it.quantity),
          unitPrice: (it.unitPricePaise / 100).toFixed(2),
          discount: it.discountPaise > 0 ? (it.discountPaise / 100).toFixed(2) : "",
          itemType: (it as { itemType?: ItemRow["itemType"] | null }).itemType ?? "product",
        }))
      : [blankItem({ productName: row.firstItem, unitPrice: (row.totalPaise / 100).toFixed(2) })],
  );
  const [gst, setGst] = useState(() => row.gstRateBps ?? 0);
  const [status, setStatus] = useState<InvoicePaymentStatus>(() => row.paymentStatus);
  const [paid, setPaid] = useState(() => (row.paymentStatus === "partial" ? (row.paidPaise / 100).toFixed(2) : ""));
  const [method, setMethod] = useState(() => row.paymentMethod ?? "cash");
  const [notes, setNotes] = useState(() => row.notes ?? "");
  const [address, setAddress] = useState(() => row.customerAddress ?? "");
  const [device, setDevice] = useState(() => row.deviceDetails ?? "");
  const [dueDate, setDueDate] = useState(() => row.dueDate ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(() => parseItemRows(items), [items]);
  const totals = useMemo(() => {
    try {
      const ok = parsed.length > 0 && parsed.every((p) => Number.isInteger(p.quantity) && p.quantity >= 1 && Number.isFinite(p.unitPricePaise) && Number.isFinite(p.discountPaise) && p.discountPaise <= p.quantity * p.unitPricePaise);
      return ok ? computeInvoiceTotals(parsed, gst) : null;
    } catch {
      return null;
    }
  }, [parsed, gst]);

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const setItem = (key: string, idx: number, patch: Partial<ItemRow>) => {
    setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
    for (const field of Object.keys(patch)) {
      const mapped = field === "unitPrice" ? "unitPricePaise" : field === "discount" ? "discountPaise" : field;
      clearError(`items.${idx}.${mapped}`);
    }
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    const check = validateInvoiceDraft({ customerName, customerPhone, parsed, totals, status, paid });
    setErrors(check.errors);
    if (Object.keys(check.errors).length || !check.normalizedPhone) return;
    setBusy(true);
    onBusyChange(true);
    const res = await runCommand("updateInvoice", {
      invoiceId: row.id,
      customerName: customerName.trim(),
      customerPhone: check.normalizedPhone,
      items: parsed,
      gstRateBps: gst,
      paymentStatus: status,
      paidPaise: check.paidPaise,
      paymentMethod: status === "unpaid" ? undefined : method,
      notes: notes.trim() || undefined,
      customerAddress: address.trim() || undefined,
      deviceDetails: device.trim() || undefined,
      dueDate: status !== "paid" && dueDate ? dueDate : undefined,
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
    toast.success(`Invoice ${row.code} updated`);
    onDone();
  }

  return (
    <form onSubmit={save} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Customer name *" error={errors.customerName}>
          <Input value={customerName} onChange={(e) => { setCustomerName(e.target.value); clearError("customerName"); }} data-testid="edit-invoice-customer-name" />
        </Field>
        <Field label="Mobile number *" error={errors.customerPhone}>
          <Input inputMode="tel" value={customerPhone} onChange={(e) => { setCustomerPhone(e.target.value); clearError("customerPhone"); }} data-testid="edit-invoice-customer-phone" />
        </Field>
      </div>
      <InvoiceExtraFields address={address} setAddress={setAddress} device={device} setDevice={setDevice} dueDate={dueDate} setDueDate={setDueDate} showDue={status !== "paid"} errors={errors} />

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">Items &amp; repair charges</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setItems((xs) => [...xs, blankItem()])} disabled={items.length >= 50}><PlusIcon /> Add item</Button>
        </div>
        {items.map((r, i) => (
          <div key={r.key} className="rounded-xl border border-border p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Item {i + 1}</span>
              {items.length > 1 ? <Button type="button" variant="ghost" size="sm" onClick={() => setItems((xs) => xs.filter((x) => x.key !== r.key))}><Trash2Icon /></Button> : null}
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-6">
              <Field className="sm:col-span-3" label="Product name / repair charge *" error={errors[`items.${i}.productName`]}>
                <Input value={r.productName} onChange={(e) => setItem(r.key, i, { productName: e.target.value })} />
              </Field>
              <ItemTypeField value={r.itemType} onChange={(v) => setItem(r.key, i, { itemType: v })} />
              <Field className="sm:col-span-2" label="Brand (optional)" error={errors[`items.${i}.brand`]}>
                <Input list="invoice-brands" value={r.brand} onChange={(e) => setItem(r.key, i, { brand: e.target.value })} />
              </Field>
              <Field className="sm:col-span-2" label="Model (optional)" error={errors[`items.${i}.model`]}>
                <Input value={r.model} onChange={(e) => setItem(r.key, i, { model: e.target.value })} />
              </Field>
              <Field className="sm:col-span-1" label="Qty" error={errors[`items.${i}.quantity`]}>
                <Input inputMode="numeric" value={r.quantity} onChange={(e) => setItem(r.key, i, { quantity: e.target.value.replace(/\D/g, "") })} />
              </Field>
              <Field className="sm:col-span-2" label="Unit price (₹) *" error={errors[`items.${i}.unitPricePaise`]}>
                <Input inputMode="decimal" value={r.unitPrice} onChange={(e) => setItem(r.key, i, { unitPrice: e.target.value })} />
              </Field>
              <Field className="sm:col-span-1" label="Discount (₹)" error={errors[`items.${i}.discountPaise`]}>
                <Input inputMode="decimal" value={r.discount} onChange={(e) => setItem(r.key, i, { discount: e.target.value })} placeholder="0" />
              </Field>
            </div>
          </div>
        ))}
      </div>

      <PaymentFields
        gst={gst}
        setGst={setGst}
        status={status}
        setStatus={(v) => { setStatus(v); clearError("paidPaise"); }}
        paid={paid}
        setPaid={(v) => { setPaid(v); clearError("paidPaise"); }}
        method={method}
        setMethod={setMethod}
        totalPaise={totals?.totalPaise ?? 0}
        errors={errors}
        idPrefix="edit-invoice"
      />
      <Field label="Notes (optional)"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} /></Field>
      <TotalsBox totals={totals} />

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button type="submit" disabled={busy} data-testid="edit-invoice-save">{busy ? <Loader2Icon className="animate-spin" /> : null} Save changes</Button>
      </div>
    </form>
  );
}

function EditInvoiceDialog({
  row,
  open,
  onOpenChange,
  onDone,
}: {
  row: InvoiceRow | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  if (!row) return null;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!busy) onOpenChange(v); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="invoice-edit-dialog">
        <DialogHeader>
          <DialogTitle>Edit invoice · {row.code}</DialogTitle>
          <DialogDescription>Totals and the PDF are recalculated automatically when you save.</DialogDescription>
        </DialogHeader>
        {open ? (
          <EditInvoiceForm
            key={`${row.id}-${row.totalPaise}-${row.paidPaise}-${row.paymentStatus}`}
            row={row}
            onCancel={() => onOpenChange(false)}
            onDone={() => { onOpenChange(false); onDone(); }}
            onBusyChange={setBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function UpdatePaymentForm({ row, onClose, onDone }: { row: InvoiceRow; onClose: () => void; onDone: () => void }) {
  const [status, setStatus] = useState<InvoicePaymentStatus>(() => row.paymentStatus);
  const [paid, setPaid] = useState(() => (row.paymentStatus === "partial" ? (row.paidPaise / 100).toFixed(2) : ""));
  const [method, setMethod] = useState(() => row.paymentMethod ?? "cash");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function save() {
    const paidPaise = status === "partial" ? rupeesToPaise(paid) : undefined;
    if (status === "partial") {
      if (row.totalPaise <= 0) {
        setErrors({ paidPaise: "Partial payment requires a total greater than ₹0." });
        return;
      }
      if (!Number.isFinite(paidPaise!) || paidPaise! <= 0 || paidPaise! >= row.totalPaise) {
        setErrors({ paidPaise: "Enter an amount more than 0 and less than the total." });
        return;
      }
    }
    setBusy(true);
    const res = await runCommand("updateInvoicePayment", { invoiceId: row.id, paymentStatus: status, paidPaise, paymentMethod: status === "unpaid" ? undefined : method });
    setBusy(false);
    if (!res.ok) { toast.error(res.error.message); return; }
    toast.success("Payment updated");
    onDone();
  }

  return (
    <>
      <PaymentFields
        gst={0}
        setGst={() => undefined}
        showGst={false}
        status={status}
        setStatus={(v) => { setStatus(v); setErrors({}); }}
        paid={paid}
        setPaid={(v) => { setPaid(v); setErrors({}); }}
        method={method}
        setMethod={setMethod}
        totalPaise={row.totalPaise}
        errors={errors}
        idPrefix="pay-invoice"
      />
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose} disabled={busy}>Close</Button><Button onClick={save} disabled={busy}>{busy ? <Loader2Icon className="animate-spin" /> : null} Save</Button></div>
    </>
  );
}

type PaymentEntryRow = NonNullable<InvoiceRow["payments"]>[number];
const ENTRY_LABEL: Record<PaymentEntryRow["kind"], string> = { advance: "Advance", payment: "Payment", correction: "Correction", earlier: "Received earlier" };

/** Total, advance, received and balance for one invoice, worked out from the payment history. */
export function invoiceMoney(row: Pick<InvoiceRow, "totalPaise" | "paidPaise" | "payments">) {
  const list = row.payments ?? [];
  const advancePaise = list.find((p) => p.kind === "advance")?.amountPaise ?? 0;
  const receivedPaise = row.paidPaise;
  return { totalPaise: row.totalPaise, advancePaise, receivedPaise, balancePaise: Math.max(0, row.totalPaise - receivedPaise) };
}

function MoneyLine({ label, paise, strong, tone }: { label: string; paise: number; strong?: boolean; tone?: "warning" | "success" }) {
  return (
    <div className={cn("flex items-center justify-between gap-4 text-sm", strong && "font-semibold", tone === "warning" && "text-warning", tone === "success" && "text-success")}>
      <span className={strong ? undefined : "text-muted-foreground"}>{label}</span>
      <Money paise={paise} />
    </div>
  );
}

function AddPaymentForm({ row, onDone }: { row: InvoiceRow; onDone: () => void }) {
  const balance = Math.max(0, row.totalPaise - row.paidPaise);
  const [amount, setAmount] = useState(() => (balance / 100).toFixed(2));
  const [method, setMethod] = useState(() => row.paymentMethod ?? "cash");
  const [note, setNote] = useState("");
  const [requestId, setRequestId] = useState(newRequestId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const amountPaise = rupeesToPaise(amount);
    if (!Number.isFinite(amountPaise) || amountPaise < 100) { setError("Enter an amount of at least ₹1."); return; }
    if (amountPaise > balance) { setError(`The amount is more than the balance (₹${(balance / 100).toFixed(2)}).`); return; }
    setBusy(true);
    const res = await runCommand("recordInvoicePayment", { invoiceId: row.id, amountPaise, paymentMethod: method, note: note.trim() || undefined, clientRequestId: requestId });
    setBusy(false);
    if (!res.ok) { setError(res.error.fieldErrors?.amountPaise?.[0] ?? res.error.message); return; }
    toast.success(amountPaise === balance ? "Payment saved — fully paid" : "Payment saved");
    setRequestId(newRequestId());
    onDone();
  }

  return (
    <div className="space-y-3 rounded-lg border border-border p-3" data-testid="invoice-add-payment">
      <p className="text-sm font-semibold">Take a payment</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Amount (₹)" error={error}>
          <Input inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setError(null); }} data-testid="invoice-add-payment-amount" />
        </Field>
        <Field label="Method">
          <select className={inputClassName} value={method} onChange={(e) => setMethod(e.target.value)}>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABEL[m] ?? m}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Note (optional)"><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Final payment at delivery" /></Field>
      <div className="flex justify-end"><Button onClick={save} disabled={busy} data-testid="invoice-add-payment-save">{busy ? <Loader2Icon className="animate-spin" /> : null} Save payment</Button></div>
    </div>
  );
}

function UpdatePaymentDialog({ row, isAdmin, onDone }: { row: InvoiceRow; isAdmin: boolean; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const m = invoiceMoney(row);
  const history = row.payments ?? [];
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)} data-testid={`invoice-pay-${row.id}`}>Payment</Button>
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setCorrecting(false); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Payments · {row.code}</DialogTitle><DialogDescription>{row.customerName} · {row.customerPhone}</DialogDescription></DialogHeader>
          <div className="space-y-1.5 rounded-lg bg-muted/50 p-3" data-testid="invoice-money-summary">
            <MoneyLine label="Total amount" paise={m.totalPaise} strong />
            <MoneyLine label="Advance" paise={m.advancePaise} />
            <MoneyLine label="Received so far" paise={m.receivedPaise} />
            <MoneyLine label="Balance" paise={m.balancePaise} strong tone={m.balancePaise > 0 ? "warning" : "success"} />
          </div>
          {history.length ? (
            <ul className="divide-y divide-border rounded-lg border border-border text-sm" data-testid="invoice-payment-history">
              {history.map((p) => (
                <li key={p.id} className="flex items-start justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <p className="font-medium">{ENTRY_LABEL[p.kind]}{p.method ? ` · ${PAYMENT_METHOD_LABEL[p.method] ?? p.method}` : ""}</p>
                    <p className="text-xs text-muted-foreground">{p.atMs ? new Date(p.atMs).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : ""}{p.byName && p.kind !== "earlier" ? ` · ${p.byName}` : ""}{p.note ? ` · ${p.note}` : ""}</p>
                  </div>
                  <span className={cn("shrink-0 font-semibold", p.amountPaise < 0 && "text-destructive")}>{p.amountPaise < 0 ? "−" : "+"}<Money paise={Math.abs(p.amountPaise)} /></span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No payments yet.</p>
          )}
          {open && m.balancePaise > 0 && !correcting ? <AddPaymentForm key={`${row.id}-${row.paidPaise}`} row={row} onDone={() => { setOpen(false); onDone(); }} /> : null}
          {isAdmin ? (
            correcting ? (
              <div className="space-y-3 rounded-lg border border-dashed border-border p-3">
                <p className="text-sm font-semibold">Correct the amount received</p>
                <p className="text-xs text-muted-foreground">Use only to fix a mistake. The change is added to the history; earlier entries stay.</p>
                <UpdatePaymentForm key={`${row.id}-${row.paymentStatus}-${row.paidPaise}-${row.paymentMethod ?? ""}`} row={row} onClose={() => setCorrecting(false)} onDone={() => { setOpen(false); setCorrecting(false); onDone(); }} />
              </div>
            ) : (
              <Button variant="link" size="sm" className="h-auto self-start p-0 text-xs" onClick={() => setCorrecting(true)}>Correct a mistake</Button>
            )
          ) : null}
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
    if (reason.trim().length < 3) { toast.error("Please give a reason (at least 3 characters)."); return; }
    setBusy(true);
    const res = await runCommand(command, { ...input, reason: reason.trim() });
    setBusy(false);
    if (!res.ok) { toast.error(res.error.message); return; }
    toast.success("Cancelled");
    setReason("");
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

type HistoryFilter = "all" | "paid" | "partial" | "unpaid" | "overdue" | "cancelled";

export function InvoiceHistory({ newHref, embedded = false }: { newHref: string; embedded?: boolean }) {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const allowed = isAdmin || (profile?.role === "staff" && (profile.permissions.includes("invoices.create" as never) || profile.permissions.includes("invoices.view" as never)));
  const canCreate = isAdmin || (profile?.role === "staff" && profile.permissions.includes("invoices.create" as never));
  const { rows, error, reload, extra } = useCommandList<InvoiceRow>("listInvoices", (d: { invoices: InvoiceRow[] }) => d.invoices, !!allowed);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const todayKey = toBusinessDateKey(new Date());
  const isOverdue = (r: InvoiceRow) => r.status !== "cancelled" && r.balancePaise > 0 && !!r.dueDate && r.dueDate < todayKey;
  const [previewRow, setPreviewRow] = useState<InvoiceRow | null>(null);
  const [editRow, setEditRow] = useState<InvoiceRow | null>(null);

  const counts = useMemo(() => {
    const all = rows ?? [];
    return {
      all: all.length,
      paid: all.filter((r) => r.status !== "cancelled" && r.paymentStatus === "paid").length,
      partial: all.filter((r) => r.status !== "cancelled" && r.paymentStatus === "partial").length,
      unpaid: all.filter((r) => r.status !== "cancelled" && r.paymentStatus === "unpaid").length,
      overdue: all.filter(isOverdue).length,
      cancelled: all.filter((r) => r.status === "cancelled").length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isOverdue depends only on todayKey
  }, [rows, todayKey]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => {
      if (filter === "cancelled" && r.status !== "cancelled") return false;
      if (filter === "overdue" && !isOverdue(r)) return false;
      if (filter !== "all" && filter !== "cancelled" && filter !== "overdue" && (r.status === "cancelled" || r.paymentStatus !== filter)) return false;
      const day = r.issuedAtMs ? toBusinessDateKey(new Date(r.issuedAtMs)) : "";
      if (from && day < from) return false;
      if (to && day > to) return false;
      if (!needle) return true;
      return `${r.code} ${r.customerName} ${r.customerPhone} ${r.firstItem} ${r.repairId ?? ""} ${r.saleCode ?? ""}`.toLowerCase().includes(needle);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isOverdue depends only on todayKey
  }, [rows, q, filter, from, to, todayKey]);

  const renderActions = (r: InvoiceRow) => (
    <div className="flex flex-wrap items-center gap-1">
      <Button size="sm" variant="ghost" onClick={() => setPreviewRow(r)} aria-label={`Preview ${r.code}`} title="Preview" data-testid={`invoice-preview-${r.id}`}>
        <EyeIcon />
      </Button>
      {r.status !== "cancelled" && canCreate && r.kind === "manual" ? (
        <Button size="sm" variant="ghost" onClick={() => setEditRow(r)} aria-label={`Edit ${r.code}`} title="Edit" data-testid={`invoice-edit-${r.id}`}>
          <PencilIcon />
        </Button>
      ) : null}
      <Button asChild size="sm" variant="ghost"><a href={`/api/product-invoices/${r.id}?download=1`} aria-label={`Download ${r.code}`} title="Download PDF"><FileDownIcon /></a></Button>
      <Button asChild size="sm" variant="ghost"><a href={`/api/product-invoices/${r.id}`} target="_blank" rel="noreferrer" aria-label={`Print ${r.code}`} title="Print"><PrinterIcon /></a></Button>
      {r.status !== "cancelled" ? (
        <Button asChild size="sm" className="bg-[#25D366] text-white hover:bg-[#1ebe5b]"><a href={invoiceWhatsappHref({ ...r, invoiceId: r.id })} target="_blank" rel="noopener noreferrer" aria-label={`Send ${r.code} on WhatsApp Business`}><WhatsAppGlyph className="size-3.5" /> WhatsApp Business</a></Button>
      ) : null}
      {r.status !== "cancelled" && canCreate ? <UpdatePaymentDialog row={r} isAdmin={isAdmin} onDone={() => void reload()} /> : null}
      {r.status !== "cancelled" && isAdmin && r.kind === "manual" ? <ReasonDialog label="Cancel" title={`Cancel invoice ${r.code}?`} command="cancelInvoice" input={{ invoiceId: r.id }} onDone={() => void reload()} testId={`invoice-cancel-${r.id}`} /> : null}
    </div>
  );

  const body = !profile ? null : !allowed ? (
    <p className="text-sm text-muted-foreground">You do not have permission to see invoices.</p>
  ) : (
    <div className="space-y-4" data-testid="invoice-history">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Input className="w-full sm:w-72" placeholder="Search invoice, customer, mobile…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search invoices" />
          <span className="flex items-center gap-1.5">
            <Input type="date" className="h-9 w-auto" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From date" data-testid="invoice-filter-from" />
            <span className="text-xs text-muted-foreground">to</span>
            <Input type="date" className="h-9 w-auto" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date" data-testid="invoice-filter-to" />
          </span>
          {q || from || to ? <Button variant="ghost" size="sm" onClick={() => { setQ(""); setFrom(""); setTo(""); }}>Clear</Button> : null}
          <Button variant="ghost" size="sm" onClick={() => void reload()}><RefreshCwIcon /> Refresh</Button>
        </div>
        {extra.scope === "mine" ? <span className="text-xs text-muted-foreground">Showing invoices you created.</span> : null}
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter invoices by status">
        {([
          ["all", "All"],
          ["paid", "Paid"],
          ["partial", "Partial"],
          ["unpaid", "Unpaid"],
          ["overdue", "Overdue"],
          ["cancelled", "Cancelled"],
        ] as const).map(([key, label]) => (
          <Button
            key={key}
            type="button"
            size="sm"
            variant={filter === key ? "default" : "outline"}
            onClick={() => setFilter(key)}
          >
            {label} ({counts[key]})
          </Button>
        ))}
      </div>

      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
          <span>{error}</span>
          <Button size="sm" variant="outline" onClick={() => void reload()}>Retry</Button>
        </div>
      ) : null}

      {rows === null && !error ? (
        <div className="space-y-2">
          <div className="skeleton-shimmer h-16 rounded-xl bg-muted" />
          <div className="skeleton-shimmer h-16 rounded-xl bg-muted" />
          <div className="skeleton-shimmer h-16 rounded-xl bg-muted" />
        </div>
      ) : null}

      {rows && !filtered.length ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          <p>{rows.length ? "No invoices match your search or filter." : "No invoices yet."}</p>
          {canCreate && !rows.length ? (
            <Button asChild size="sm" className="mt-3"><Link href={newHref}><PlusIcon /> Create invoice</Link></Button>
          ) : null}
        </div>
      ) : null}

      {filtered.length ? (
        <>
          {/* Mobile card layout */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {filtered.map((r) => (
              <div key={r.id} className={cn("space-y-2.5 rounded-xl border border-border bg-card p-4 text-sm", r.status === "cancelled" && "opacity-65")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-semibold">{r.code}</p>
                    <button type="button" className="truncate text-left font-medium hover:text-primary hover:underline" onClick={() => setQ(r.customerPhone.replace(/^\+91/, ""))} title="Show this customer's invoices">{r.customerName}</button>
                    <CustomerPhoneWithActions phone={r.customerPhone} customerName={r.customerName} size="sm" className="mt-1" />
                  </div>
                  <div className="text-right">
                    <Money paise={r.totalPaise} className="font-semibold" />
                    <div className="mt-1 flex justify-end gap-1">
                      {r.status === "cancelled" ? <Badge tone="danger">Cancelled</Badge> : <PaymentStatusBadge status={r.paymentStatus} />}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {r.firstItem}{r.itemCount > 1 ? ` +${r.itemCount - 1} more` : ""}
                  {r.balancePaise > 0 && r.status !== "cancelled" ? <> · <span className="font-medium text-warning">Due <Money paise={r.balancePaise} /></span></> : null}
                  {isOverdue(r) ? <> · <span className="font-semibold text-destructive">Overdue</span></> : null}
                </p>
                <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
                  <span>{r.issuedAtMs ? new Date(r.issuedAtMs).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—"}</span>
                </div>
                <div className="border-t border-border pt-2">{renderActions(r)}</div>
              </div>
            ))}
          </div>

          {/* Desktop / tablet table */}
          <div className="hidden overflow-x-auto rounded-xl border border-border md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr><th className="px-3 py-2">Invoice</th><th className="px-3 py-2">Customer</th><th className="px-3 py-2">Items</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2">Payment</th><th className="px-3 py-2">Date</th><th className="px-3 py-2">Actions</th></tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id} className={cn("border-t border-border align-top", r.status === "cancelled" && "opacity-60")} data-testid={`invoice-row-${r.id}`}>
                    <td className="px-3 py-2">
                      <p className="font-mono text-xs">{r.code}</p>
                      {r.status === "cancelled" ? <Badge tone="danger">Cancelled</Badge> : r.kind === "refurbished_sale" ? <span className="text-xs text-muted-foreground">Laptop sale {r.saleCode}</span> : r.repairId ? <span className="font-mono text-[11px] text-primary">{r.repairId}</span> : null}
                    </td>
                    <td className="px-3 py-2"><button type="button" className="text-left font-medium hover:text-primary hover:underline" onClick={() => setQ(r.customerPhone.replace(/^\+91/, ""))} title="Show this customer's invoices" data-testid={`invoice-customer-${r.id}`}>{r.customerName}</button><CustomerPhoneWithActions phone={r.customerPhone} customerName={r.customerName} size="sm" className="mt-1" /></td>
                    <td className="px-3 py-2">{r.firstItem}{r.itemCount > 1 ? <span className="text-xs text-muted-foreground"> +{r.itemCount - 1} more</span> : null}</td>
                    <td className="px-3 py-2 text-right"><Money paise={r.totalPaise} />{r.balancePaise > 0 && r.status !== "cancelled" ? <p className="text-xs text-warning">Due <Money paise={r.balancePaise} /></p> : null}{r.dueDate && r.balancePaise > 0 && r.status !== "cancelled" ? <p className={cn("text-[11px]", isOverdue(r) ? "font-semibold text-destructive" : "text-muted-foreground")}>{isOverdue(r) ? "Overdue · " : "By "}{new Date(`${r.dueDate}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</p> : null}</td>
                    <td className="px-3 py-2"><PaymentStatusBadge status={r.paymentStatus} /></td>
                    <td className="px-3 py-2 whitespace-nowrap text-xs">{r.issuedAtMs ? new Date(r.issuedAtMs).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—"}<p className="text-muted-foreground">{r.createdBy}</p></td>
                    <td className="px-3 py-2">{renderActions(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      <InvoicePreviewDialog
        preview={previewRow ? rowToPreview(previewRow) : null}
        open={!!previewRow}
        onOpenChange={(v) => { if (!v) setPreviewRow(null); }}
        onEdit={previewRow && previewRow.status !== "cancelled" && canCreate && previewRow.kind === "manual" ? () => setEditRow(previewRow) : undefined}
      />
      <EditInvoiceDialog
        row={editRow}
        open={!!editRow}
        onOpenChange={(v) => { if (!v) setEditRow(null); }}
        onDone={() => void reload()}
      />
    </div>
  );

  if (embedded) return body;
  return (
    <PortalPage title="Invoices" actions={canCreate ? <Button asChild data-testid="invoice-new"><Link href={newHref}><PlusIcon /> Create invoice</Link></Button> : null}>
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
    const normalizedPhone = normalizeIndianMobile(customerPhone);
    if (!normalizedPhone) errs.customerPhone = "Enter a valid 10-digit mobile number.";
    if (!Number.isFinite(pricePaise) || pricePaise < 100) errs.sellingPricePaise = "Enter the selling price.";
    if (!Number.isFinite(discountPaise) || discountPaise >= pricePaise) errs.discountPaise = "Discount must be less than the selling price.";
    const paidPaise = status === "partial" ? rupeesToPaise(paid) : undefined;
    if (status === "partial" && totals && (!Number.isFinite(paidPaise!) || paidPaise! <= 0 || paidPaise! >= totals.totalPaise)) errs.paidPaise = "Enter an amount more than 0 and less than the total.";
    setErrors(errs);
    if (Object.keys(errs).length || !normalizedPhone) return;
    setBusy(true);
    onBusyChange(true);
    const res = await runCommand<{ saleId: string; code: string; invoiceId: string; invoiceCode: string; totalPaise: number; shareToken: string; duplicate: boolean }>("recordRefurbishedSale", {
      listingId: listing.id, customerName: customerName.trim(), customerPhone: normalizedPhone, sellingPricePaise: pricePaise, discountPaise,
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
    setIssued({ invoiceId: d.invoiceId, code: d.invoiceCode, totalPaise: d.totalPaise, customerName: customerName.trim(), customerPhone: normalizedPhone, shareToken: d.shareToken, duplicate: d.duplicate, saleCode: d.code });
    toast.success(`Sold — ${d.code}`);
    onSold?.();
  }

  return (
    <>
      <DialogHeader><DialogTitle>Sell · {listing.title}</DialogTitle><DialogDescription>{listing.brand} {listing.model} · listed at <Money paise={listPrice} /> · {listing.warrantyMonths} month warranty</DialogDescription></DialogHeader>
      {issued ? (
        <InvoiceIssuedPanel issued={issued} title={`Sale ${issued.saleCode} recorded`} />
      ) : (
        <div className="space-y-4" data-testid="sell-form">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
}

export function RefurbishedSalesHistory({ reloadKey = 0 }: { reloadKey?: number }) {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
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
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2">Sale</th><th className="px-3 py-2">Laptop</th><th className="px-3 py-2">Customer</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2">Payment</th><th className="px-3 py-2">Date</th><th className="px-3 py-2">Actions</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={cn("border-t border-border align-top", r.status === "cancelled" && "opacity-60")} data-testid={`sale-row-${r.id}`}>
                  <td className="px-3 py-2"><p className="font-mono text-xs">{r.code}</p><p className="font-mono text-xs text-muted-foreground">{r.invoiceCode}</p>{r.status === "cancelled" ? <Badge tone="danger">Cancelled</Badge> : null}</td>
                  <td className="px-3 py-2"><p className="font-medium">{r.laptop.title}</p><p className="text-xs text-muted-foreground">{r.laptop.brand} {r.laptop.model}</p></td>
                  <td className="px-3 py-2"><p>{r.customerName}</p><CustomerPhoneWithActions phone={r.customerPhone} customerName={r.customerName} size="sm" className="mt-1" /></td>
                  <td className="px-3 py-2 text-right"><Money paise={r.totalPaise} />{r.discountPaise ? <p className="text-xs text-muted-foreground">incl. <Money paise={r.discountPaise} /> off</p> : null}</td>
                  <td className="px-3 py-2"><PaymentStatusBadge status={r.paymentStatus} /></td>
                  <td className="px-3 py-2 text-xs whitespace-nowrap">{r.soldAtMs ? new Date(r.soldAtMs).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—"}<p className="text-muted-foreground">{r.soldBy?.name}</p></td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <Button asChild size="sm" variant="ghost"><a href={`/api/product-invoices/${r.invoiceId}`} target="_blank" rel="noreferrer" aria-label={`Invoice ${r.invoiceCode}`}><FileDownIcon /></a></Button>
                      {r.status === "completed" && r.shareToken ? <Button asChild size="sm" variant="ghost" className="text-[#128C7E]"><a href={invoiceWhatsappHref({ customerName: r.customerName, customerPhone: r.customerPhone, code: r.invoiceCode, totalPaise: r.totalPaise, invoiceId: r.invoiceId, shareToken: r.shareToken })} target="_blank" rel="noopener noreferrer" aria-label="Send invoice on WhatsApp Business"><SendIcon /></a></Button> : null}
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
