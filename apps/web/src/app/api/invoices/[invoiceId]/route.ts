import { can } from "@lsc/business-rules";
import { AppError, adminAuth, assertInvoiceOwnedByEmail, getInvoicePdf, loadCaller } from "@lsc/server";
import { cookies } from "next/headers";
import { bearer, handleError, newRequestId } from "@/lib/api/server";
import { SESSION_COOKIE } from "@/lib/session/constants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Authorized invoice download — no public or long-lived file URLs are ever issued. */
export async function GET(req: Request, { params }: { params: Promise<{ invoiceId: string }> }) {
  const requestId = newRequestId();
  try {
    const { invoiceId } = await params;
    const token = bearer(req);
    const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
    const decoded = token ? await adminAuth().verifyIdToken(token, true) : cookie ? await adminAuth().verifySessionCookie(cookie, true) : null;
    if (!decoded) throw new AppError("UNAUTHENTICATED", "Please sign in.");
    // Customers have no accounts: a Google-verified email may download its own job's invoice.
    if (token && decoded.firebase?.sign_in_provider === "google.com" && decoded.email && decoded.email_verified) {
      await assertInvoiceOwnedByEmail(invoiceId, { uid: decoded.uid, email: decoded.email.toLowerCase() });
      const { bytes, filename } = await getInvoicePdf(invoiceId);
      return new Response(Buffer.from(bytes), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${filename}"`, "Cache-Control": "private, no-store" },
      });
    }
    const caller = await loadCaller(decoded.uid);
    if (!caller || caller.status !== "active") throw new AppError("UNAUTHENTICATED", "Please sign in.");
    const { bytes, filename, invoice } = await getInvoicePdf(invoiceId);
    const inv = invoice as typeof invoice & { dealerId?: string | null };
    const allowed = can(caller, "invoices.view") || (caller.role === "customer" && caller.customerId === inv.customerId && !inv.dealerId) || (caller.role === "dealer" && !!inv.dealerId && caller.dealerId === inv.dealerId);
    if (!allowed) throw new AppError("NOT_FOUND", "Invoice not found.");
    return new Response(Buffer.from(bytes), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${filename}"`, "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return handleError(error, "invoice.download", requestId);
  }
}
