import { APP_NAME } from "@lsc/constants";

export type EmailDeliveryStatus = "pending" | "queued" | "sent" | "delivered" | "failed" | "not_configured";

export interface EmailSendRequest {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailSendResult {
  status: EmailDeliveryStatus;
  provider: string | null;
  messageId: string | null;
  error: string | null;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host.endsWith(".local") ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function getEmailProviderStatus(): { configured: boolean; provider: string | null; from: string | null } {
  const provider = process.env.EMAIL_PROVIDER?.trim().toLowerCase() || (process.env.RESEND_API_KEY?.trim() ? "resend" : "");
  const from = process.env.EMAIL_FROM?.trim() || null;
  if (provider === "resend" && process.env.RESEND_API_KEY?.trim() && from) {
    return { configured: true, provider: "resend", from };
  }
  if (provider === "webhook" && process.env.EMAIL_WEBHOOK_URL?.trim() && isSafeHttpsUrl(process.env.EMAIL_WEBHOOK_URL.trim()) && from) {
    return { configured: true, provider: "webhook", from };
  }
  return { configured: false, provider: provider || null, from };
}

/**
 * Provider abstraction for outbound transactional email.
 * Never invents successful delivery: returns `not_configured` when credentials are absent,
 * `sent` only when an external provider confirms acceptance, and `failed` on any error.
 */
export async function sendTransactionalEmail(req: EmailSendRequest): Promise<EmailSendResult> {
  const cfg = getEmailProviderStatus();
  if (!cfg.configured || !cfg.provider || !cfg.from) {
    return {
      status: "not_configured",
      provider: null,
      messageId: null,
      error: "Email provider is not configured. Set EMAIL_PROVIDER=resend, RESEND_API_KEY, and EMAIL_FROM.",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    if (cfg.provider === "resend") {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: cfg.from,
          to: [req.to],
          subject: req.subject,
          text: req.text,
          html: req.html,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (res.ok && json.id) {
        return { status: "sent", provider: "resend", messageId: json.id, error: null };
      }
      return {
        status: "failed",
        provider: "resend",
        messageId: null,
        error: json.message ?? `Provider returned HTTP ${res.status}`,
      };
    }

    if (cfg.provider === "webhook") {
      const url = process.env.EMAIL_WEBHOOK_URL!.trim();
      if (!isSafeHttpsUrl(url)) {
        return { status: "failed", provider: "webhook", messageId: null, error: "Invalid EMAIL_WEBHOOK_URL." };
      }
      const res = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          ...(process.env.EMAIL_WEBHOOK_SECRET?.trim()
            ? { Authorization: `Bearer ${process.env.EMAIL_WEBHOOK_SECRET.trim()}` }
            : {}),
        },
        body: JSON.stringify({ from: cfg.from, ...req }),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; messageId?: string; error?: string };
      if (res.ok) {
        return { status: "sent", provider: "webhook", messageId: json.id ?? json.messageId ?? null, error: null };
      }
      return {
        status: "failed",
        provider: "webhook",
        messageId: null,
        error: json.error ?? `Provider returned HTTP ${res.status}`,
      };
    }

    return { status: "not_configured", provider: null, messageId: null, error: "Unsupported email provider." };
  } catch (err) {
    return {
      status: "failed",
      provider: cfg.provider,
      messageId: null,
      error: err instanceof Error ? err.message : "Email delivery request failed.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export function buildStaffInvitationEmail(params: {
  staffName: string;
  designationLabel: string;
  invitationLink: string;
  expiryDate: string;
  businessName?: string;
  supportPhone?: string;
  invitationMessage?: string | null;
}): Omit<EmailSendRequest, "to"> {
  const business = params.businessName?.trim() || APP_NAME;
  const subject = `You're Invited to Join ${business}`;
  const noteBlock = params.invitationMessage?.trim() ? `\nNote from Admin:\n${params.invitationMessage.trim()}\n` : "";
  const contactLine = params.supportPhone?.trim()
    ? `Need help? Contact ${business} at ${params.supportPhone.trim()}.`
    : `Need help? Contact the ${business} administrator.`;

  const text = [
    `Hello ${params.staffName},`,
    "",
    `You have been invited to join ${business} as a ${params.designationLabel}.`,
    noteBlock,
    "To activate your staff account, open your secure single-use invitation link below and set your password:",
    params.invitationLink,
    "",
    `Invitation expiry: ${params.expiryDate}`,
    "",
    "Registration instructions:",
    "1. Open the secure invitation link above.",
    "2. Verify your invited email address and choose a strong password (at least 10 characters with letters and numbers).",
    "3. Sign in at the Staff Portal using your email and new password.",
    "",
    contactLine,
    "",
    `Welcome to ${business}!`,
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  const safeName = escapeHtml(params.staffName);
  const safeBusiness = escapeHtml(business);
  const safeDesignation = escapeHtml(params.designationLabel);
  const safeLink = escapeHtml(params.invitationLink);
  const safeExpiry = escapeHtml(params.expiryDate);
  const safeContact = escapeHtml(contactLine);
  const safeNote = params.invitationMessage?.trim()
    ? `<p style="margin:16px 0;padding:12px 14px;background:#f8fafc;border-left:3px solid #f97316;border-radius:6px;color:#334155;">${escapeHtml(params.invitationMessage.trim())}</p>`
    : "";

  const html = `<!doctype html><html><body style="font-family:Inter,Arial,sans-serif;background:#f8fafc;color:#0f172a;padding:24px;">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:28px;">
<h2 style="margin:0 0 12px;color:#1e293b;">You're Invited to Join ${safeBusiness}</h2>
<p style="margin:0 0 12px;">Hello <strong>${safeName}</strong>,</p>
<p style="margin:0 0 16px;">You have been invited to join <strong>${safeBusiness}</strong> as a <strong>${safeDesignation}</strong>.</p>
${safeNote}
<p style="margin:0 0 16px;">Complete your staff registration using your secure single-use invitation link:</p>
<p style="margin:20px 0;"><a href="${safeLink}" style="display:inline-block;background:#f97316;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px;">Complete Registration</a></p>
<p style="margin:0 0 12px;font-size:13px;color:#475569;word-break:break-all;">Direct link: <a href="${safeLink}">${safeLink}</a></p>
<p style="margin:0 0 16px;font-size:13px;color:#475569;"><strong>Invitation expiry:</strong> ${safeExpiry}</p>
<ol style="margin:0 0 16px;padding-left:20px;font-size:13px;color:#334155;line-height:1.6;">
<li>Open the invitation link above.</li>
<li>Confirm your invited email and set a strong password (10+ characters with letters and numbers).</li>
<li>Sign in to the Staff Portal with your email and password.</li>
</ol>
<p style="margin:0;font-size:12px;color:#64748b;">${safeContact}</p>
</div></body></html>`;

  return { subject, text, html };
}
