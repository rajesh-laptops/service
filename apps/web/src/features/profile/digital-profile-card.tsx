"use client";

import { BRAND_ICONS, DEFAULT_PROFILE_THEME, SOCIAL_KEYS, type BrandKey, type ProfileTheme, type SocialKey } from "@lsc/constants";
import type { QrStyle } from "@lsc/validation";
import {
  CalendarIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  FileTextIcon,
  GlobeIcon,
  LinkIcon,
  MailIcon,
  MapIcon,
  MusicIcon,
  PhoneIcon,
  Share2Icon,
  StoreIcon,
  UserPlusIcon,
  VideoIcon,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { profileUrl } from "./profile-url";

export interface ProfileButtons {
  call: boolean;
  whatsapp: boolean;
  email: boolean;
  website: boolean;
  save: boolean;
  share: boolean;
}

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
  logoUrl?: string | null;
  theme?: ProfileTheme;
  buttons?: ProfileButtons;
  socials?: Partial<Record<SocialKey, string>>;
  customLinks?: { id: string; label: string; url: string; icon: string }[];
  qrStyle?: QrStyle | null;
}

type Labels = Record<"call" | "whatsapp" | "email" | "website" | "save" | "share" | "copy" | "copied" | "qr" | "downloadQr", string>;

const ALL_BUTTONS: ProfileButtons = { call: true, whatsapp: true, email: true, website: true, save: true, share: true };

/* ------------------------------- helpers ---------------------------------- */

/** 10-digit Indian mobile from any saved form: "+919876543210", "919876543210", "98765 43210". */
export function mobile10(v: string | null | undefined): string | null {
  const d = (v ?? "").replace(/\D/g, "");
  const ten = d.length > 10 ? d.slice(-10) : d;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

/** Only http(s) links are ever rendered as hrefs (older data is sanitized here too). */
export function safeHref(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `https://${url.replace(/^[a-z][a-z0-9+.-]*:/i, "")}`;
}

/** QR code (PNG data URL) for a profile link — plain style; generated in the browser. */
export function useProfileQr(url: string | null, style?: QrStyle | null): string | null {
  const [png, setPng] = useState<string | null>(null);
  const styleKey = style ? JSON.stringify(style) : "";
  useEffect(() => {
    let alive = true;
    if (!url) return;
    if (style) {
      void import("@/features/qr/render")
        .then(({ renderQrCanvas }) => renderQrCanvas(url, style, 640))
        .then((c) => alive && setPng(c.toDataURL("image/png")))
        .catch(() => undefined);
    } else {
      void import("qrcode").then((QR) =>
        QR.toDataURL(url, { width: 640, margin: 1, errorCorrectionLevel: "M", color: { dark: "#0B2E83", light: "#FFFFFF" } }).then((d) => alive && setPng(d)),
      );
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- styleKey captures the style
  }, [url, styleKey]);
  return url ? png : null;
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
    ...SOCIAL_KEYS.flatMap((k) => (p.socials?.[k] ? [`X-SOCIALPROFILE;TYPE=${k}:${p.socials[k]}`] : [])),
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

function readableOn(hex: string) {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) > 0.45 ? "#0B1220" : "#FFFFFF";
}

export function BrandGlyph({ brand, className }: { brand: BrandKey; className?: string }) {
  const b = BRAND_ICONS[brand];
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d={b.path} />
    </svg>
  );
}

const LUCIDE_LINK_ICONS: Record<string, LucideIcon> = { link: LinkIcon, globe: GlobeIcon, store: StoreIcon, calendar: CalendarIcon, map: MapIcon, file: FileTextIcon, video: VideoIcon, music: MusicIcon };
export function LinkGlyph({ icon, className }: { icon: string; className?: string }) {
  if (icon in BRAND_ICONS) return <BrandGlyph brand={icon as BrandKey} className={className} />;
  const I = LUCIDE_LINK_ICONS[icon] ?? LinkIcon;
  return <I className={className} aria-hidden="true" />;
}

const FONTS: Record<ProfileTheme["font"], string> = {
  sans: "var(--font-sans, ui-sans-serif, system-ui, sans-serif)",
  serif: '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Times New Roman", serif',
  rounded: 'ui-rounded, "SF Pro Rounded", "Nunito", "Segoe UI", system-ui, sans-serif',
  mono: 'ui-monospace, "SF Mono", "Cascadia Code", "Roboto Mono", monospace',
};

/** CSS variables for a theme (used by the card and the public page background). */
export function themeVars(t: ProfileTheme): CSSProperties {
  const dark = t.background === "dark";
  const surface = dark ? "#0F172A" : t.background === "tinted" ? `color-mix(in srgb, ${t.accent} 7%, #ffffff)` : "#FFFFFF";
  return {
    "--p-accent": t.accent,
    "--p-on-accent": readableOn(t.accent),
    "--p-surface": surface,
    "--p-fg": dark ? "#F8FAFC" : "#0B1220",
    "--p-muted": dark ? "#94A3B8" : "#475569",
    "--p-border": dark ? "rgb(255 255 255 / 0.12)" : "rgb(15 23 42 / 0.10)",
    "--p-soft": `color-mix(in srgb, ${t.accent} ${dark ? 22 : 12}%, transparent)`,
    "--p-page": dark ? "#020617" : t.background === "gradient" ? `linear-gradient(160deg, color-mix(in srgb, ${t.accent} 18%, #ffffff), #ffffff 55%)` : `radial-gradient(80% 60% at 50% 0%, color-mix(in srgb, ${t.accent} 12%, transparent), transparent)`,
    fontFamily: FONTS[t.font],
  } as CSSProperties;
}

/* --------------------------------- card ----------------------------------- */

/**
 * The profile card — used by the public page (laptoprefix.in/<username>) and as the live preview
 * in the editor, so what people see is exactly what the owner previewed.
 */
export function DigitalProfileCard({ p, labels }: { p: DigitalProfileView; labels: Labels }) {
  const theme = p.theme ?? DEFAULT_PROFILE_THEME;
  const btn = p.buttons ?? ALL_BUTTONS;
  const url = profileUrl(p.username);
  const phone = btn.call ? mobile10(p.phone) : null;
  const whatsapp = btn.whatsapp ? mobile10(p.whatsapp) : null;
  const email = btn.email ? p.email : null;
  const website = btn.website ? p.website : null;
  const qr = useProfileQr(url, p.qrStyle ?? null);
  const [copied, setCopied] = useState(false);
  const initials = p.displayName.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const left = theme.align === "left";
  const socials = SOCIAL_KEYS.filter((k) => !!p.socials?.[k]);
  const links = p.customLinks ?? [];

  const share = async () => {
    const data = { title: p.displayName, text: [p.designation, p.company].filter(Boolean).join(" · "), url };
    if (navigator.share) await navigator.share(data).catch(() => undefined);
    else await copy();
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

  const shape = theme.buttonShape === "pill" ? "rounded-full" : theme.buttonShape === "square" ? "rounded-md" : "rounded-xl";
  /** Primary action uses the chosen button style; the rest use the matching secondary look. */
  const btnCls = (primary: boolean) =>
    cn(
      "press-effect flex h-12 w-full items-center justify-center gap-2 px-4 text-sm font-semibold transition-[filter,background-color,border-color,transform] duration-150 hover:brightness-[1.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)] [&_svg]:size-[18px] [&_svg]:shrink-0",
      shape,
      primary && theme.buttonStyle === "solid" && "bg-[var(--p-accent)] text-[var(--p-on-accent)] shadow-sm",
      (primary ? theme.buttonStyle === "outline" : theme.buttonStyle !== "soft") && "border border-[var(--p-border)] bg-transparent text-[var(--p-fg)] hover:border-[var(--p-accent)]",
      (primary ? theme.buttonStyle === "soft" : theme.buttonStyle === "soft") && "bg-[var(--p-soft)] text-[var(--p-fg)]",
      primary && theme.buttonStyle === "outline" && "border-2 border-[var(--p-accent)] text-[var(--p-accent)]",
    );
  const avatarShape = theme.avatarShape === "circle" ? "rounded-full" : theme.avatarShape === "rounded" ? "rounded-[1.75rem]" : "rounded-lg";
  const shadow = theme.shadow === "none" ? "" : theme.shadow === "soft" ? "shadow-[0_20px_50px_-28px_rgb(15_23_42/0.45)]" : "shadow-[0_40px_80px_-30px_rgb(15_23_42/0.65)]";
  const ghost = "press-effect flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium text-[var(--p-muted)] transition-colors hover:bg-[var(--p-soft)] hover:text-[var(--p-fg)] [&_svg]:size-[18px]";

  const action = (key: string, href: string, icon: ReactNode, text: string, primary: boolean, external = false) => (
    <a key={key} href={href} className={btnCls(primary)} {...(external ? { target: "_blank", rel: "noreferrer noopener" } : {})}>
      {icon} <span className="truncate">{text}</span>
    </a>
  );
  const contact: ReactNode[] = [];
  if (phone) contact.push(action("call", `tel:+91${phone}`, <PhoneIcon />, `${labels.call} · +91 ${phone.slice(0, 5)} ${phone.slice(5)}`, contact.length === 0));
  if (whatsapp) contact.push(action("wa", `https://wa.me/91${whatsapp}`, <BrandGlyph brand="whatsapp" />, labels.whatsapp, contact.length === 0, true));
  if (email) contact.push(action("email", `mailto:${email}`, <MailIcon />, email, contact.length === 0));
  if (website) contact.push(action("web", safeHref(website), <GlobeIcon />, labels.website, contact.length === 0, true));

  return (
    <article
      className={cn("animate-card-enter mx-auto w-full max-w-md overflow-hidden rounded-[1.75rem] bg-[var(--p-surface)] text-[var(--p-fg)]", theme.border && "border border-[var(--p-border)]", shadow, theme.template === "glass" && "bg-[color-mix(in_srgb,var(--p-surface)_82%,transparent)] backdrop-blur-xl")}
      style={themeVars(theme)}
      data-testid="digital-profile"
      data-template={theme.template}
    >
      <div className={cn("relative overflow-hidden", theme.coverHeight === "tall" ? "h-48 sm:h-52" : "h-36 sm:h-40")} style={{ background: `linear-gradient(135deg, ${theme.accent}, color-mix(in srgb, ${theme.accent} 55%, #0B1220))` }} data-testid="profile-cover">
        {p.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- user-uploaded cover photo
          <img src={p.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(60%_80%_at_85%_10%,rgb(255_255_255/0.28),transparent),radial-gradient(50%_70%_at_0%_100%,rgb(0_0_0/0.25),transparent)]" aria-hidden="true" />
        )}
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/30 to-transparent" aria-hidden="true" />
        {p.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- user-uploaded logo
          <img src={p.logoUrl} alt="" className="absolute top-3 right-3 h-10 max-w-[40%] rounded-lg bg-white/90 object-contain p-1.5 shadow-sm backdrop-blur" data-testid="profile-logo" />
        ) : null}
      </div>

      <div className={cn("relative -mt-14 px-6 pb-6", left ? "text-left" : "text-center")}>
        {p.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- user-uploaded public profile photo
          <img src={p.photoUrl} alt={p.displayName} className={cn("size-28 border-4 border-[var(--p-surface)] object-cover shadow-lg", avatarShape, !left && "mx-auto")} data-testid="profile-avatar" />
        ) : (
          <div className={cn("flex size-28 items-center justify-center border-4 border-[var(--p-surface)] bg-[var(--p-accent)] text-3xl font-bold text-[var(--p-on-accent)] shadow-lg", avatarShape, !left && "mx-auto")}>{initials}</div>
        )}
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-balance">{p.displayName}</h1>
        {p.designation ? <p className="mt-0.5 text-sm font-semibold" style={{ color: theme.background === "dark" ? "var(--p-fg)" : "var(--p-accent)" }}>{p.designation}</p> : null}
        {p.company ? <p className="text-sm text-[var(--p-muted)]">{p.company}</p> : null}
        {p.about ? <p className={cn("mt-3 max-w-sm text-sm leading-relaxed text-[var(--p-muted)]", !left && "mx-auto")}>{p.about}</p> : null}

        {socials.length ? (
          <ul className={cn("mt-4 flex flex-wrap gap-2", !left && "justify-center")} aria-label="Social media" data-testid="profile-socials">
            {socials.map((k) => (
              <li key={k}>
                <a href={safeHref(p.socials![k]!)} target="_blank" rel="noreferrer noopener" aria-label={BRAND_ICONS[k].label} title={BRAND_ICONS[k].label} className="group flex size-10 items-center justify-center rounded-full border border-[var(--p-border)] text-[var(--p-fg)] transition-[transform,color,background-color,border-color] duration-150 hover:-translate-y-0.5 hover:border-transparent hover:bg-[var(--brand)] hover:text-white" style={{ "--brand": BRAND_ICONS[k].color } as CSSProperties}>
                  <BrandGlyph brand={k} className="size-[18px]" />
                </a>
              </li>
            ))}
          </ul>
        ) : null}

        {contact.length ? <div className="mt-5 grid grid-cols-1 gap-2">{contact}</div> : null}

        {links.length ? (
          <ul className="mt-3 grid grid-cols-1 gap-2" data-testid="profile-links">
            {links.map((l) => (
              <li key={l.id}>
                <a href={safeHref(l.url)} target="_blank" rel="noreferrer noopener" className={btnCls(false)}>
                  <LinkGlyph icon={l.icon} /> <span className="truncate">{l.label}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : null}

        <div className={cn("mt-3 grid gap-2", btn.save && btn.share ? "grid-cols-3" : btn.save || btn.share ? "grid-cols-2" : "grid-cols-1")}>
          {btn.save ? (
            <button type="button" className={ghost} onClick={() => download(`data:text/vcard;charset=utf-8,${encodeURIComponent(vcard(p))}`, `${p.username}.vcf`)}>
              <UserPlusIcon /> {labels.save}
            </button>
          ) : null}
          {btn.share ? (
            <button type="button" className={ghost} onClick={() => void share()} data-testid="profile-share">
              <Share2Icon /> {labels.share}
            </button>
          ) : null}
          <button type="button" className={ghost} onClick={() => void copy()} data-testid="profile-copy">
            {copied ? <CheckIcon /> : <CopyIcon />} {labels.copy}
          </button>
        </div>

        <div className="mt-5 rounded-2xl border border-[var(--p-border)] bg-white p-4 text-center">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- generated QR data URL
            <img src={qr} alt={labels.qr} className="mx-auto size-44 object-contain" data-testid="profile-qr" />
          ) : (
            <div className="skeleton-shimmer mx-auto size-44 rounded-lg bg-slate-100" />
          )}
          <p className="mt-2 font-mono text-xs break-all text-slate-600">{url.replace("https://", "")}</p>
          <button type="button" className="press-effect mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 [&_svg]:size-4" disabled={!qr} onClick={() => qr && download(qr, `${p.username}-qr.png`)}>
            <DownloadIcon /> {labels.downloadQr}
          </button>
        </div>
      </div>
    </article>
  );
}
