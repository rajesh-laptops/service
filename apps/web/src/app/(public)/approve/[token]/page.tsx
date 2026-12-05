import { approvalLinkPath, isAdminConfigured } from "@lsc/server";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata = { robots: { index: false, follow: false } };

/** Older WhatsApp messages linked to /approve/<token>; approvals now happen on the tracking page. */
export default async function ApproveRedirect({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const target = isAdminConfigured() ? await approvalLinkPath(decodeURIComponent(token)).catch(() => "/track") : "/track";
  redirect(target);
}
