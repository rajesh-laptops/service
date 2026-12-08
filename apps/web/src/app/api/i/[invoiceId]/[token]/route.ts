import { getSharedInvoicePdf } from "@lsc/server";
import { handleError, newRequestId } from "@/lib/api/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The customer's invoice link (sent on WhatsApp). Works only with the secret token for that invoice. */
export async function GET(_req: Request, { params }: { params: Promise<{ invoiceId: string; token: string }> }) {
  const requestId = newRequestId();
  try {
    const { invoiceId, token } = await params;
    const { bytes, filename } = await getSharedInvoicePdf(invoiceId, token);
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (error) {
    return handleError(error, "invoice.shared", requestId);
  }
}
