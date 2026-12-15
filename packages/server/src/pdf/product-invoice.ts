import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { BRAND_MARK_PNG_BASE64 } from "./brand-mark";
import { money } from "./invoice";

/**
 * A4 product invoice (manual invoices and refurbished laptop sales): itemised products with brand
 * and model, per-line discount, GST split into CGST + SGST, payment status, multi-page tables.
 * Standard PDF fonts cover Latin text only; other scripts are replaced safely (see invoice.ts).
 */
export interface ProductInvoicePdfInput {
  code: string;
  kind: "manual" | "refurbished_sale";
  status: "issued" | "cancelled";
  issuedAt: Date;
  customerName: string;
  customerPhone: string;
  customerAddress?: string | null;
  deviceDetails?: string | null;
  /** YYYY-MM-DD */
  dueDate?: string | null;
  repairId?: string | null;
  saleCode?: string | null;
  items: { productName: string; brand: string; model: string | null; quantity: number; unitPricePaise: number; discountPaise: number; amountPaise: number; itemType?: "service" | "part" | "product" | null }[];
  subtotalPaise: number;
  discountPaise: number;
  taxableValuePaise: number;
  gstRateBps: number;
  cgstPaise: number;
  sgstPaise: number;
  totalPaise: number;
  paymentStatus: "paid" | "partial" | "unpaid";
  paidPaise: number;
  balancePaise: number;
  paymentMethod: string | null;
  notes: string | null;
  warrantyMonths?: number | null;
  business: { businessName?: string | null; address?: string | null; city?: string | null; pincode?: string | null; phone?: string | null; email?: string | null; gstin?: string | null };
  terms: string | null;
}

const NAVY = rgb(16 / 255, 24 / 255, 40 / 255);
const MUTED = rgb(100 / 255, 116 / 255, 139 / 255);
const BLUE = rgb(37 / 255, 99 / 255, 235 / 255);
const LINE = rgb(226 / 255, 232 / 255, 240 / 255);
const GREEN = rgb(22 / 255, 128 / 255, 61 / 255);
const AMBER = rgb(180 / 255, 83 / 255, 9 / 255);
const RED = rgb(185 / 255, 28 / 255, 28 / 255);

const safe = (s: unknown): string =>
  String(s ?? "")
    .replace(/₹/g, "Rs.")
    .replace(/[^\x20-\x7E\n]/g, "?");

function wrap(value: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of safe(value).split("\n")) {
    let line = "";
    for (const w of para.split(/\s+/)) {
      const next = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(next, size) > width && line) {
        out.push(line);
        line = w;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

export async function renderProductInvoicePdf(inv: ProductInvoicePdfInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Invoice ${inv.code}`);
  pdf.setProducer(inv.business.businessName ?? "Rajesh Laptop Repairs");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mark = await pdf.embedPng(Buffer.from(BRAND_MARK_PNG_BASE64, "base64")).catch(() => null);
  const W = 595.28;
  const H = 841.89;
  const L = 44;
  const R = W - 44;
  const COL = { qty: 352, unit: 420, disc: 478, amt: R - 6 };
  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;

  const text = (v: string, x: number, yy: number, f = font, size = 9, color = NAVY) => page.drawText(safe(v), { x, y: yy, size, font: f, color });
  const right = (v: string, x: number, yy: number, f = font, size = 9, color = NAVY) => {
    const s = safe(v);
    page.drawText(s, { x: x - f.widthOfTextAtSize(s, size), y: yy, size, font: f, color });
  };
  const tableHeader = () => {
    page.drawRectangle({ x: L, y: y - 7, width: R - L, height: 22, color: rgb(0.96, 0.97, 0.99) });
    text("#", L + 6, y, bold, 8.5, MUTED);
    text("Product", L + 24, y, bold, 8.5, MUTED);
    right("Qty", COL.qty, y, bold, 8.5, MUTED);
    right("Unit price", COL.unit + 4, y, bold, 8.5, MUTED);
    right("Discount", COL.disc + 4, y, bold, 8.5, MUTED);
    right("Amount", COL.amt, y, bold, 8.5, MUTED);
    y -= 22;
  };
  const newPage = (first: boolean) => {
    page = pdf.addPage([W, H]);
    pages.push(page);
    page.drawRectangle({ x: 0, y: H - 26, width: W, height: 26, color: NAVY });
    y = H - 62;
    if (mark) page.drawImage(mark, { x: L, y: y - 8, width: 30, height: 30 });
    text(inv.business.businessName ?? "Rajesh Laptop Repairs", mark ? L + 38 : L, y, bold, first ? 17 : 12);
    right(inv.business.gstin && inv.gstRateBps > 0 ? "TAX INVOICE" : "INVOICE", R, y, bold, 14, BLUE);
    if (!first) {
      right(`${inv.code} (continued)`, R, y - 16, font, 9, MUTED);
      y -= 44;
      tableHeader();
    }
  };

  newPage(true);
  y -= 16;
  const bizLines = [
    [inv.business.address, inv.business.city, inv.business.pincode].filter(Boolean).join(", "),
    inv.business.phone ? `Phone: ${inv.business.phone}` : "",
    inv.business.email ? `Email: ${inv.business.email}` : "",
    inv.business.gstin ? `GSTIN: ${inv.business.gstin}` : "",
  ].filter(Boolean);
  const metaTop = y + 2;
  for (const l of bizLines) {
    text(l, L, y, font, 8.5, MUTED);
    y -= 11;
  }
  right(`Invoice no: ${inv.code}`, R, metaTop, bold, 10);
  right(`Date: ${inv.issuedAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" })}`, R, metaTop - 13, font, 9, MUTED);
  let metaY = metaTop - 26;
  if (inv.dueDate && inv.paymentStatus !== "paid") {
    const due = new Date(`${inv.dueDate}T12:00:00+05:30`).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
    right(`Due date: ${due}`, R, metaY, bold, 9, AMBER);
    metaY -= 12;
  }
  if (inv.saleCode) {
    right(`Sale: ${inv.saleCode}`, R, metaY, font, 9, MUTED);
    metaY -= 12;
  }
  if (inv.repairId) right(`Repair ID: ${inv.repairId}`, R, metaY, font, 9, MUTED);

  y = Math.min(y, metaY) - 12;
  page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 1, color: LINE });
  y -= 18;
  text("Bill to", L, y, bold, 9, MUTED);
  const statusLabel = inv.paymentStatus === "paid" ? "PAID" : inv.paymentStatus === "partial" ? "PARTLY PAID" : "UNPAID";
  const statusColor = inv.paymentStatus === "paid" ? GREEN : inv.paymentStatus === "partial" ? AMBER : RED;
  right(`Payment: ${statusLabel}`, R, y, bold, 10, statusColor);
  y -= 14;
  text(inv.customerName, L, y, bold, 11);
  y -= 13;
  text(inv.customerPhone, L, y, font, 9, MUTED);
  if (inv.customerAddress) {
    for (const l of wrap(inv.customerAddress, font, 9, 300).slice(0, 3)) {
      y -= 12;
      text(l, L, y, font, 9, MUTED);
    }
  }
  if (inv.deviceDetails) {
    y -= 16;
    text("Laptop / device:", L, y, bold, 9);
    text(inv.deviceDetails, L + bold.widthOfTextAtSize("Laptop / device:", 9) + 5, y, font, 9);
  }
  y -= 26;

  tableHeader();
  inv.items.forEach((it, i) => {
    const name = wrap(it.productName, bold, 9, COL.qty - L - 60);
    const typeLabel = it.itemType === "service" ? "Service charge" : it.itemType === "part" ? "Spare part" : null;
    const sub = [typeLabel, it.brand, it.model].filter(Boolean).join(" · ");
    const needed = name.length * 12 + (sub ? 11 : 0) + 10;
    if (y - needed < 150) {
      newPage(false);
    }
    text(String(i + 1), L + 6, y, font, 9, MUTED);
    text(name[0] ?? "", L + 24, y, bold, 9);
    right(String(it.quantity), COL.qty, y);
    right(money(it.unitPricePaise), COL.unit + 4, y);
    right(it.discountPaise ? `- ${money(it.discountPaise)}` : "-", COL.disc + 4, y, font, 9, it.discountPaise ? NAVY : MUTED);
    right(money(it.amountPaise), COL.amt, y, bold);
    y -= 12;
    for (const extra of name.slice(1)) {
      text(extra, L + 24, y, bold, 9);
      y -= 12;
    }
    if (sub) {
      text(sub, L + 24, y, font, 8.5, MUTED);
      y -= 11;
    }
    page.drawLine({ start: { x: L, y: y + 3 }, end: { x: R, y: y + 3 }, thickness: 0.5, color: LINE });
    y -= 9;
  });

  if (y < 260) newPage(false), (y -= 4);
  y -= 6;
  const rows: [string, string, "strong" | "muted" | "normal"][] = [
    ["Subtotal", money(inv.subtotalPaise), "normal"],
    ...(inv.discountPaise ? [["Discount", `- ${money(inv.discountPaise)}`, "normal"] as [string, string, "normal"]] : []),
    ...(inv.gstRateBps > 0
      ? ([
          ["Taxable value", money(inv.taxableValuePaise), "muted"],
          [`CGST (${(inv.gstRateBps / 200).toFixed(1)}%)`, money(inv.cgstPaise), "muted"],
          [`SGST (${(inv.gstRateBps / 200).toFixed(1)}%)`, money(inv.sgstPaise), "muted"],
        ] as [string, string, "muted"][])
      : []),
    ["Total", money(inv.totalPaise), "strong"],
    ["Paid", money(inv.paidPaise), "normal"],
    ["Balance due", money(inv.balancePaise), "strong"],
  ];
  const totalsTop = y;
  for (const [label, value, kind] of rows) {
    if (kind === "strong") page.drawLine({ start: { x: 340, y: y + 12 }, end: { x: R, y: y + 12 }, thickness: 0.5, color: LINE });
    text(label, 340, y, kind === "strong" ? bold : font, kind === "strong" ? 11 : 9, kind === "muted" ? MUTED : NAVY);
    right(value, COL.amt, y, kind === "strong" ? bold : font, kind === "strong" ? 11 : 9);
    y -= kind === "strong" ? 18 : 13;
  }
  let ly = totalsTop;
  if (inv.paymentMethod) {
    text(`Payment method: ${inv.paymentMethod.replace(/_/g, " ").toUpperCase()}`, L, ly, font, 9, MUTED);
    ly -= 13;
  }
  if (inv.warrantyMonths) {
    text(`Warranty: ${inv.warrantyMonths} month${inv.warrantyMonths === 1 ? "" : "s"} from the date of sale.`, L, ly, bold, 9);
    ly -= 13;
  }
  if (inv.notes) {
    text("Notes", L, ly, bold, 9, MUTED);
    ly -= 12;
    for (const l of wrap(inv.notes, font, 9, 270).slice(0, 6)) {
      text(l, L, ly, font, 9);
      ly -= 11;
    }
  }

  y = Math.min(y, ly) - 10;
  if (inv.terms) {
    page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 1, color: LINE });
    y -= 14;
    for (const l of wrap(inv.terms, font, 8, R - L).slice(0, 8)) {
      if (y < 50) break;
      text(l, L, y, font, 8, MUTED);
      y -= 10;
    }
  }

  pages.forEach((p, i) => {
    p.drawText(safe(`This is a computer-generated invoice.   Page ${i + 1} of ${pages.length}`), { x: L, y: 28, size: 8, font, color: MUTED });
    if (inv.status === "cancelled") {
      p.drawText("CANCELLED", { x: 150, y: 380, size: 72, font: bold, color: RED, opacity: 0.18, rotate: degrees(30) });
    }
  });
  return pdf.save();
}
