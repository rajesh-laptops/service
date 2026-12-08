"use client";

import { CheckIcon, CopyIcon, DownloadIcon, GlobeIcon, MailIcon, PhoneIcon, Share2Icon, UserPlusIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { profileUrl } from "./profile-url";

export interface DigitalProfileView {
  username: string;
  displayName: string;
  designation: string | null;
  company: string | null;
  about: string | null;
  photoUrl: string | null;
  coverUrl?: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  website: string | null;
}


const WhatsAppIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
    <path d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3.7.3 1.2.5 1.6.6.7.2 1.3.2 1.8.1.5-.1 1.7-.7 1.9-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.3zM12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z" />
  </svg>
);

/** QR code (PNG data URL) for a profile link; generated in the browser. */
export function useProfileQr(url: string | null): string | null {
  const [png, setPng] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (!url) return;
    void import("qrcode").then((QR) =>
      QR.toDataURL(url, { width: 640, margin: 1, errorCorrectionLevel: "M", color: { dark: "#0B2E83", light: "#FFFFFF" } }).then((d) => alive && setPng(d)),
    );
    return () => {
      alive = false;
    };
  }, [url]);
  return url ? png : null;
}

/** 10-digit Indian mobile from any saved form: "+919876543210", "919876543210", "98765 43210". */
export function mobile10(v: string | null | undefined): string | null {
  const d = (v ?? "").replace(/\D/g, "");
  const ten = d.length > 10 ? d.slice(-10) : d;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

function vcard(p: DigitalProfileView) {
  const esc = (s: string) => s.replace(/[,;\\]/g, (m) => `\\${m}`);
  return [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${esc(p.displayName)}`,
    p.company ? `ORG:${esc(p.company)}` : null,
    p.designation ? `TITLE:${esc(p.designation)}` : null,
    mobile10(p.phone) ? `TEL;TYPE=CELL:+91${mobile10(p.phone)}` : null,
    p.email ? `EMAIL:${p.email}` : null,
    `URL:${profileUrl(p.username)}`,
    "END:VCARD",
  ]
    .filter(Boolean)
    .join("\r\n");
}

function download(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
}

/**
 * The profile card itself — used by the public page (laptoprefix.in/<username>) and as the live
 * preview in the editor, so what people see is exactly what the owner previewed.
 */
export function DigitalProfileCard({ p, labels }: { p: DigitalProfileView; labels: Record<"call" | "whatsapp" | "email" | "website" | "save" | "share" | "copy" | "copied" | "qr" | "downloadQr", string> }) {
  const url = profileUrl(p.username);
  const phone = mobile10(p.phone);
  const whatsapp = mobile10(p.whatsapp);
  const qr = useProfileQr(url);
  const [copied, setCopied] = useState(false);
  const initials = p.displayName.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  const share = async () => {
    const data = { title: p.displayName, text: [p.designation, p.company].filter(Boolean).join(" · "), url };
    if (navigator.share) {
      await navigator.share(data).catch(() => undefined);
    } else {
      await copy();
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success(labels.copied);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(url);
    }
  };

  return (
    <article className="animate-card-enter mx-auto w-full max-w-md overflow-hidden rounded-[1.75rem] border border-border bg-card shadow-[0_30px_60px_-30px_rgb(11_46_131/0.45)]" data-testid="digital-profile">
      <div className="relative h-36 overflow-hidden bg-[radial-gradient(120%_140%_at_0%_0%,#0b2e83_0%,#1d4ed8_55%,#f47721_130%)] sm:h-40" data-testid="profile-cover">
        {p.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- user-uploaded cover photo
          <img src={p.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <div className="absolute inset-0 bg-[url('/brand/mark.webp')] bg-[length:120px] bg-[right_-20px_center] bg-no-repeat opacity-10" aria-hidden="true" />
        )}
        <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/25 to-transparent" aria-hidden="true" />
      </div>
      <div className="-mt-14 px-6 pb-6 text-center">
        {p.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- user-uploaded public profile photo
          <img src={p.photoUrl} alt={p.displayName} className="mx-auto size-28 rounded-full border-4 border-card object-cover shadow-lg" />
        ) : (
          <div className="mx-auto flex size-28 items-center justify-center rounded-full border-4 border-card bg-primary text-3xl font-bold text-primary-foreground shadow-lg">{initials}</div>
        )}
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-balance">{p.displayName}</h1>
        {p.designation ? <p className="mt-0.5 text-sm font-medium text-primary">{p.designation}</p> : null}
        {p.company ? <p className="text-sm text-muted-foreground">{p.company}</p> : null}
        {p.about ? <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">{p.about}</p> : null}

        <div className="mt-5 grid gap-2">
          {phone ? (
            <Button asChild size="lg" className="press-effect h-12 rounded-xl">
              <a href={`tel:+91${phone}`}><PhoneIcon /> {labels.call} · +91 {phone.slice(0, 5)} {phone.slice(5)}</a>
            </Button>
          ) : null}
          {whatsapp ? (
            <Button asChild size="lg" variant="outline" className="press-effect h-12 rounded-xl border-success/40 bg-success-soft/60 text-success hover:bg-success-soft">
              <a href={`https://wa.me/91${whatsapp}`} target="_blank" rel="noreferrer"><WhatsAppIcon className="size-5" /> {labels.whatsapp}</a>
            </Button>
          ) : null}
          {p.email ? (
            <Button asChild size="lg" variant="outline" className="press-effect h-12 rounded-xl">
              <a href={`mailto:${p.email}`}><MailIcon /> {p.email}</a>
            </Button>
          ) : null}
          {p.website ? (
            <Button asChild size="lg" variant="outline" className="press-effect h-12 rounded-xl">
              <a href={/^https?:\/\//i.test(p.website) ? p.website : `https://${p.website.replace(/^[a-z][a-z0-9+.-]*:/i, "")}`} target="_blank" rel="noreferrer noopener"><GlobeIcon /> {labels.website}</a>
            </Button>
          ) : null}
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <Button variant="ghost" className="press-effect h-11 flex-col gap-0.5 rounded-xl text-xs" onClick={() => download(`data:text/vcard;charset=utf-8,${encodeURIComponent(vcard(p))}`, `${p.username}.vcf`)}>
            <UserPlusIcon /> {labels.save}
          </Button>
          <Button variant="ghost" className="press-effect h-11 flex-col gap-0.5 rounded-xl text-xs" onClick={() => void share()} data-testid="profile-share">
            <Share2Icon /> {labels.share}
          </Button>
          <Button variant="ghost" className="press-effect h-11 flex-col gap-0.5 rounded-xl text-xs" onClick={() => void copy()} data-testid="profile-copy">
            {copied ? <CheckIcon /> : <CopyIcon />} {labels.copy}
          </Button>
        </div>

        <div className="mt-5 rounded-2xl border border-border bg-white p-4">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- generated QR data URL
            <img src={qr} alt={labels.qr} className="mx-auto size-44" data-testid="profile-qr" />
          ) : (
            <div className="skeleton-shimmer mx-auto size-44 rounded-lg bg-muted" />
          )}
          <p className="mt-2 font-mono text-xs break-all text-slate-600">{url.replace("https://", "")}</p>
          <Button variant="outline" size="sm" className="press-effect mt-3" disabled={!qr} onClick={() => qr && download(qr, `${p.username}-qr.png`)}>
            <DownloadIcon /> {labels.downloadQr}
          </Button>
        </div>
      </div>
    </article>
  );
}
