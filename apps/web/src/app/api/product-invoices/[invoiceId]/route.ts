import { AppError, adminAuth, getProductInvoicePdfFor, loadCaller } from "@lsc/server";
import { cookies } from "next/headers";
import { bearer, handleError, newRequestId } from "@/lib/api/server";
import { SESSION_COOKIE } from "@/lib/session/constants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Team download / print of a product or refurbished-sale invoice. `?download=1` saves instead of opening. */
export async function GET(req: Request, { params }: { params: Promise<{ invoiceId: string }> }) {
  const requestId = newRequestId();
  try {
    const { invoiceId } = await params;
    const token = bearer(req);
    const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
    const decoded = token ? await adminAuth().verifyIdToken(token, true) : cookie ? await adminAuth().verifySessionCookie(cookie, true) : null;
    if (!decoded) throw new AppError("UNAUTHENTICATED", "Please sign in.");
    const caller = await loadCaller(decoded.uid);
    if (!caller || caller.status !== "active") throw new AppError("UNAUTHENTICATED", "Please sign in.");
    const { bytes, filename } = await getProductInvoicePdfFor(caller, invoiceId);
    const disposition = new URL(req.url).searchParams.get("download") ? "attachment" : "inline";
    return new Response(Buffer.from(bytes), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `${disposition}; filename="${filename}"`, "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return handleError(error, "product_invoice.download", requestId);
  }
}
