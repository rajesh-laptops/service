/**
 * Digital profile design model, shared by the server (validation/storage) and the web app
 * (editor, public card). Everything here is plain data so it can travel in Firestore and JSON.
 */
import type { BrandKey } from "./brand-icons";

export const PROFILE_TEMPLATES = ["classic", "midnight", "minimal", "bold", "elegant", "glass"] as const;
export type ProfileTemplate = (typeof PROFILE_TEMPLATES)[number];

export const PROFILE_BACKGROUNDS = ["light", "tinted", "dark", "gradient"] as const;
export const PROFILE_FONTS = ["sans", "serif", "rounded", "mono"] as const;
export const PROFILE_BUTTON_SHAPES = ["rounded", "pill", "square"] as const;
export const PROFILE_BUTTON_STYLES = ["solid", "outline", "soft"] as const;
export const PROFILE_SHADOWS = ["none", "soft", "strong"] as const;
export const PROFILE_AVATAR_SHAPES = ["circle", "rounded", "square"] as const;
export const PROFILE_ALIGNS = ["center", "left"] as const;
export const PROFILE_COVER_HEIGHTS = ["short", "tall"] as const;

export interface ProfileTheme {
  template: ProfileTemplate;
  accent: string;
  background: (typeof PROFILE_BACKGROUNDS)[number];
  font: (typeof PROFILE_FONTS)[number];
  buttonShape: (typeof PROFILE_BUTTON_SHAPES)[number];
  buttonStyle: (typeof PROFILE_BUTTON_STYLES)[number];
  shadow: (typeof PROFILE_SHADOWS)[number];
  border: boolean;
  avatarShape: (typeof PROFILE_AVATAR_SHAPES)[number];
  align: (typeof PROFILE_ALIGNS)[number];
  coverHeight: (typeof PROFILE_COVER_HEIGHTS)[number];
}

/** Each template is a complete, coherent starting point; every value can then be changed. */
export const TEMPLATE_PRESETS: Record<ProfileTemplate, ProfileTheme> = {
  classic: { template: "classic", accent: "#1D4ED8", background: "light", font: "sans", buttonShape: "rounded", buttonStyle: "solid", shadow: "soft", border: true, avatarShape: "circle", align: "center", coverHeight: "short" },
  midnight: { template: "midnight", accent: "#60A5FA", background: "dark", font: "sans", buttonShape: "pill", buttonStyle: "soft", shadow: "strong", border: false, avatarShape: "circle", align: "center", coverHeight: "tall" },
  minimal: { template: "minimal", accent: "#111827", background: "light", font: "sans", buttonShape: "square", buttonStyle: "outline", shadow: "none", border: true, avatarShape: "rounded", align: "left", coverHeight: "short" },
  bold: { template: "bold", accent: "#F47721", background: "gradient", font: "rounded", buttonShape: "pill", buttonStyle: "solid", shadow: "strong", border: false, avatarShape: "circle", align: "center", coverHeight: "tall" },
  elegant: { template: "elegant", accent: "#7C5C2E", background: "tinted", font: "serif", buttonShape: "rounded", buttonStyle: "outline", shadow: "soft", border: true, avatarShape: "circle", align: "center", coverHeight: "short" },
  glass: { template: "glass", accent: "#0EA5E9", background: "gradient", font: "sans", buttonShape: "rounded", buttonStyle: "soft", shadow: "soft", border: false, avatarShape: "rounded", align: "center", coverHeight: "tall" },
};
export const DEFAULT_PROFILE_THEME: ProfileTheme = TEMPLATE_PRESETS.classic;

export const PROFILE_BUTTON_KEYS = ["call", "whatsapp", "email", "website", "save", "share"] as const;
export type ProfileButtonKey = (typeof PROFILE_BUTTON_KEYS)[number];

/* --------------------------------- socials -------------------------------- */

export interface SocialPlatform {
  key: BrandKey;
  label: string;
  /** Hosts a pasted link may use. */
  hosts: readonly string[];
  /** Build the link from a bare handle such as "@laptoprefix". */
  fromHandle: (handle: string) => string;
  placeholder: string;
}

const handle = (h: string) => h.replace(/^@+/, "").trim();

/** The fixed social fields on every profile (and the business settings). */
export const SOCIAL_PLATFORMS: readonly SocialPlatform[] = [
  { key: "instagram", label: "Instagram", hosts: ["instagram.com"], fromHandle: (h) => `https://instagram.com/${handle(h)}`, placeholder: "@yourname or instagram.com/yourname" },
  { key: "youtube", label: "YouTube", hosts: ["youtube.com", "youtu.be"], fromHandle: (h) => `https://youtube.com/@${handle(h)}`, placeholder: "@channel or youtube.com/@channel" },
  { key: "facebook", label: "Facebook", hosts: ["facebook.com", "fb.com", "fb.me"], fromHandle: (h) => `https://facebook.com/${handle(h)}`, placeholder: "page name or facebook.com/page" },
  { key: "linkedin", label: "LinkedIn", hosts: ["linkedin.com", "lnkd.in"], fromHandle: (h) => `https://linkedin.com/in/${handle(h)}`, placeholder: "profile id or linkedin.com/in/you" },
  { key: "x", label: "X (Twitter)", hosts: ["x.com", "twitter.com"], fromHandle: (h) => `https://x.com/${handle(h)}`, placeholder: "@handle or x.com/handle" },
  { key: "telegram", label: "Telegram", hosts: ["t.me", "telegram.me"], fromHandle: (h) => `https://t.me/${handle(h)}`, placeholder: "@username or t.me/username" },
] as const;
export type SocialKey = "instagram" | "youtube" | "facebook" | "linkedin" | "x" | "telegram";
export const SOCIAL_KEYS: readonly SocialKey[] = ["instagram", "youtube", "facebook", "linkedin", "x", "telegram"];

const HANDLE_RE = /^@?[A-Za-z0-9._-]{1,60}$/;

/** Minimal URL shape (the shared packages are compiled without DOM/Node types). */
export interface ParsedUrl { protocol: string; hostname: string; toString(): string }
/** WHATWG URL parser available in browsers, Node and edge runtimes; null when invalid. */
export function parseUrl(input: string): ParsedUrl | null {
  const Ctor = (globalThis as unknown as { URL: new (u: string) => ParsedUrl & { protocol: string } }).URL;
  try {
    return new Ctor(input);
  } catch {
    return null;
  }
}

/**
 * Turns what someone typed (handle or link) into a safe https link for that platform.
 * Returns null when it is neither a handle nor a link to that platform.
 */
export function normalizeSocial(key: SocialKey, raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  const p = SOCIAL_PLATFORMS.find((s) => s.key === key)!;
  if (HANDLE_RE.test(v) && !v.includes(".") ) return p.fromHandle(v);
  const url = parseUrl(/^https?:\/\//i.test(v) ? v : `https://${v}`);
  if (!url) return HANDLE_RE.test(v) ? p.fromHandle(v) : null;
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.)/, "");
  if (!p.hosts.some((h) => host === h || host.endsWith(`.${h}`))) return HANDLE_RE.test(v) ? p.fromHandle(v) : null;
  url.protocol = "https:";
  return url.toString().replace(/\/$/, "");
}

/** Icons people can pick for a custom link. */
export const CUSTOM_LINK_ICONS = ["link", "globe", "store", "calendar", "map", "file", "video", "music", "github", "threads", "pinterest", "snapchat", "spotify", "discord", "googlemaps", "behance", "dribbble", "tiktok", "medium", "googleplay", "appstore"] as const;
export type CustomLinkIcon = (typeof CUSTOM_LINK_ICONS)[number];
/** Most custom links a profile can hold (keeps the public page fast). */
export const MAX_CUSTOM_LINKS = 30;
