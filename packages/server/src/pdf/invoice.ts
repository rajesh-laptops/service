import { BRAND_MARK_PNG_BASE64 } from "./brand-mark";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { InvoiceDoc } from "@lsc/shared-types";

/**
 * Professional A4 invoice. Standard PDF fonts only cover WinAnsi (Latin) characters, so the
 * currency is printed as "Rs." and any non-Latin text (e.g. Telugu names) is replaced safely.
 * Embedding a Noto font is a documented enhancement for fully localized PDFs.
 */
const NAVY = rgb(16 / 255, 24 / 255, 40 / 255);
const MUTED = rgb(100 / 255, 116 / 255, 139 / 255);
const BLUE = rgb(37 / 255, 99 / 255, 235 / 255);
const LINE = rgb(226 / 255, 232 / 255, 240 / 255);

const safe = (s: unknown): string =>
  String(s ?? "")
    .replace(/₹/g, "Rs.")
    .replace(/[^\x20-\x7E\n]/g, "?");

export const money = (paise: number): string => {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100).toString();
  const last3 = rupees.slice(-3);
  const rest = rupees.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last3}` : last3;
  return `${sign}Rs. ${grouped}.${String(abs % 100).padStart(2, "0")}`;
};

function text(page: PDFPage, value: string, x: number, y: number, font: PDFFont, size = 10, color = NAVY) {
  page.drawText(safe(value), { x, y, size, font, color });
}

function rightText(page: PDFPage, value: string, xRight: number, y: number, font: PDFFont, size = 10, color = NAVY) {
  const v = safe(value);
  page.drawText(v, { x: xRight - font.widthOfTextAtSize(v, size), y, size, font, color });
}

function wrap(value: string, font: PDFFont, size: number, width: number): string[] {
  const words = safe(value).split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) > width && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export async function renderInvoicePdf(inv: InvoiceDoc & { business?: Record<string, string | null | undefined>; terms?: string | null; notes?: string | null }): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Invoice ${inv.code}`);
  pdf.setProducer("Rajesh Laptop Repairs");
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const b = inv.business ?? {};
  const L = 48;
  const R = 547;
  let y = 790;

  page.drawRectangle({ x: 0, y: 812, width: 595.28, height: 30, color: NAVY });
  // Brand mark beside the business name.
  const mark = await pdf.embedPng(Buffer.from(BRAND_MARK_PNG_BASE64, "base64")).catch(() => null);
  if (mark) page.drawImage(mark, { x: L, y: y - 9, width: 30, height: 30 });
  text(page, b.businessName ?? "Rajesh Laptop Repairs", mark ? L + 38 : L, y, bold, 18);
  rightText(page, "TAX INVOICE", R, y, bold, 14, BLUE);
  y -= 16;
  for (const line of [b.address && `${b.address}, ${b.city ?? ""} ${b.pincode ?? ""}`, b.phone && `Phone: ${b.phone}`, b.email && `Email: ${b.email}`, b.gstin && `GSTIN: ${b.gstin}`].filter(Boolean) as string[]) {
    text(page, line, L, y, font, 9, MUTED);
    y -= 12;
  }
  const issued = inv.issuedAt?.toDate?.() ?? new Date();
  rightText(page, `Invoice: ${inv.code}`, R, 774, bold, 10);
  rightText(page, `Date: ${issued.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}`, R, 760, font, 9, MUTED);
  rightText(page, `Service ID: ${inv.serviceCode}`, R, 748, font, 9, MUTED);

  y = Math.min(y, 720) - 8;
  page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 1, color: LINE });
  y -= 20;
  text(page, "Bill to", L, y, bold, 10, MUTED);
  text(page, "Device", 320, y, bold, 10, MUTED);
  y -= 14;
  text(page, inv.customerName, L, y, bold, 11);
  text(page, `${inv.laptop.brand} ${inv.laptop.model}`, 320, y, bold, 11);
  y -= 13;
  text(page, inv.customerPhone, L, y, font, 9, MUTED);
  if (inv.laptop.serialNumber) text(page, `S/N: ${inv.laptop.serialNumber}`, 320, y, font, 9, MUTED);
  y -= 22;
  if (inv.diagnosisSummary) {
    text(page, "Diagnosis", L, y, bold, 10, MUTED);
    y -= 13;
    for (const l of wrap(inv.diagnosisSummary, font, 9, R - L).slice(0, 4)) {
      text(page, l, L, y, font, 9);
      y -= 12;
    }
    y -= 8;
  }

  // Line items
  page.drawRectangle({ x: L, y: y - 6, width: R - L, height: 22, color: rgb(0.97, 0.98, 0.99) });
  text(page, "Description", L + 8, y, bold, 9, MUTED);
  rightText(page, "Qty", 380, y, bold, 9, MUTED);
  rightText(page, "Unit price", 460, y, bold, 9, MUTED);
  rightText(page, "Amount", R - 8, y, bold, 9, MUTED);
  y -= 24;
  for (const line of inv.lines) {
    const desc = wrap(`${line.description} (${line.type})`, font, 9, 300);
    text(page, desc[0] ?? "", L + 8, y, font, 9);
    rightText(page, String(line.quantity), 380, y, font, 9);
    rightText(page, money(line.unitPricePaise), 460, y, font, 9);
    rightText(page, money(line.quantity * line.unitPricePaise), R - 8, y, font, 9);
    y -= 14;
    for (const extra of desc.slice(1, 3)) {
      text(page, extra, L + 8, y, font, 9, MUTED);
      y -= 12;
    }
    page.drawLine({ start: { x: L, y: y + 4 }, end: { x: R, y: y + 4 }, thickness: 0.5, color: LINE });
    y -= 4;
    if (y < 220) break;
  }

  y -= 8;
  const rows: [string, string, boolean?][] = [
    ["Subtotal", money(inv.subtotalPaise)],
    ...(inv.discountPaise ? [["Discount", `- ${money(inv.discountPaise)}`] as [string, string]] : []),
    [`GST (${(inv.taxRateBps / 100).toFixed(2)}%)`, money(inv.taxPaise)],
    ["Total", money(inv.totalPaise), true],
    ["Paid", money(inv.paidPaise)],
    ["Balance due", money(inv.balancePaise), true],
  ];
  for (const [label, value, strong] of rows) {
    text(page, label, 360, y, strong ? bold : font, strong ? 11 : 9, strong ? NAVY : MUTED);
    rightText(page, value, R - 8, y, strong ? bold : font, strong ? 11 : 9);
    y -= strong ? 18 : 14;
  }
  if (inv.paymentMethods?.length) {
    text(page, `Payment method(s): ${inv.paymentMethods.join(", ").replace(/_/g, " ")}`, L, y + 30, font, 9, MUTED);
  }

  y = Math.min(y, 200);
  page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 1, color: LINE });
  y -= 16;
  text(page, inv.warrantyDays > 0 ? `Warranty: ${inv.warrantyDays} days on the repaired components from the date of delivery.` : "Warranty: not applicable.", L, y, bold, 9);
  y -= 14;
  for (const l of wrap(inv.terms || "Physical damage, liquid damage and software issues after delivery are not covered by warranty. Please retain this invoice for warranty claims.", font, 8, R - L).slice(0, 8)) {
    text(page, l, L, y, font, 8, MUTED);
    y -= 11;
  }
  text(page, "This is a computer-generated invoice.", L, 40, font, 8, MUTED);
  return pdf.save();
}
