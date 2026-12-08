/**
 * What each QR type encodes. Pure functions (no DOM) so they are unit-tested and reused by the
 * studio, saved designs and the profile card.
 */
import { normalizeSocial, parseUrl, type SocialKey } from "@lsc/constants";
import type { QrContentType } from "@lsc/validation";

export type QrFields = Record<string, string>;
export interface QrPayloadResult {
  payload: string | null;
  /** Human message when something required is missing or invalid. */
  error: string | null;
}

export interface QrFieldDef {
  name: string;
  label: string;
  type?: "text" | "textarea" | "url" | "tel" | "email" | "number" | "datetime-local" | "select" | "password";
  placeholder?: string;
  options?: { value: string; label: string }[];
  required?: boolean;
}

export interface QrTypeDef {
  type: QrContentType;
  label: string;
  hint: string;
  fields: QrFieldDef[];
}

const ok = (payload: string): QrPayloadResult => ({ payload, error: null });
const fail = (error: string): QrPayloadResult => ({ payload: null, error });
const v = (f: QrFields, k: string) => (f[k] ?? "").trim();

/** https link check that also adds https:// to a bare domain. */
export function toHttpUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
  const u = parseUrl(withScheme);
  if (!u || (u.protocol !== "https:" && u.protocol !== "http:") || !u.hostname.includes(".")) return null;
  return u.toString();
}

/** Indian mobile → +91XXXXXXXXXX; international numbers starting with + are kept (digits only). */
export function toPhone(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const digits = s.replace(/\D/g, "");
  if (s.startsWith("+") && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  const ten = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits.length === 11 && digits.startsWith("0") ? digits.slice(1) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? `+91${ten}` : null;
}

/** Escaping for MECARD-style Wi-Fi strings: \ ; , : " */
export const escWifi = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");
/** Escaping for vCard / iCalendar text values. */
export const escVText = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");

/** "2026-12-24T18:30" → "20261224T183000" (floating local time, as most scanners expect). */
export function toICalLocal(dt: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(dt.trim());
  return m ? `${m[1]}${m[2]}${m[3]}T${m[4]}${m[5]}00` : null;
}

export const UPI_ID_RE = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9.\-]{1,64}$/;
const APP_HOSTS = { android: ["play.google.com"], ios: ["apps.apple.com", "itunes.apple.com"] } as const;

function hostOf(url: string | null) {
  return url ? (parseUrl(url)?.hostname.toLowerCase().replace(/^www\./, "") ?? "") : "";
}

export function buildQrPayload(type: QrContentType, f: QrFields, opts: { origin?: string } = {}): QrPayloadResult {
  const origin = opts.origin ?? "https://laptoprefix.in";
  switch (type) {
    case "business":
    case "profile":
    case "website": {
      const url = toHttpUrl(v(f, "url"));
      return url ? ok(url) : fail("Enter a web address, e.g. https://laptoprefix.in");
    }
    case "social": {
      const platform = (v(f, "platform") || "instagram") as SocialKey;
      const url = normalizeSocial(platform, v(f, "handle"));
      return url ? ok(url) : fail("Enter a handle (e.g. @laptoprefix) or a link to that platform");
    }
    case "whatsapp": {
      const phone = toPhone(v(f, "phone"));
      if (!phone) return fail("Enter a valid WhatsApp number");
      const msg = v(f, "message");
      return ok(`https://wa.me/${phone.slice(1)}${msg ? `?text=${encodeURIComponent(msg)}` : ""}`);
    }
    case "vcard": {
      const first = v(f, "firstName");
      const last = v(f, "lastName");
      if (!first && !last && !v(f, "org")) return fail("Enter a name or company");
      const phone = v(f, "phone") ? toPhone(v(f, "phone")) : null;
      if (v(f, "phone") && !phone) return fail("Enter a valid phone number");
      const email = v(f, "email");
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Enter a valid email");
      const site = v(f, "website") ? toHttpUrl(v(f, "website")) : null;
      if (v(f, "website") && !site) return fail("Enter a valid website");
      const lines = [
        "BEGIN:VCARD",
        "VERSION:3.0",
        `N:${escVText(last)};${escVText(first)};;;`,
        `FN:${escVText([first, last].filter(Boolean).join(" ") || v(f, "org"))}`,
        v(f, "org") ? `ORG:${escVText(v(f, "org"))}` : null,
        v(f, "title") ? `TITLE:${escVText(v(f, "title"))}` : null,
        phone ? `TEL;TYPE=CELL:${phone}` : null,
        email ? `EMAIL:${email}` : null,
        site ? `URL:${site}` : null,
        v(f, "address") ? `ADR;TYPE=WORK:;;${escVText(v(f, "address"))};;;;` : null,
        v(f, "note") ? `NOTE:${escVText(v(f, "note"))}` : null,
        "END:VCARD",
      ];
      return ok(lines.filter(Boolean).join("\n"));
    }
    case "wifi": {
      const ssid = v(f, "ssid");
      if (!ssid) return fail("Enter the Wi-Fi network name");
      const enc = (v(f, "encryption") || "WPA") as "WPA" | "WEP" | "nopass";
      const pass = f.password ?? "";
      if (enc !== "nopass" && !pass) return fail("Enter the Wi-Fi password, or choose No password");
      const hidden = v(f, "hidden") === "true";
      return ok(`WIFI:T:${enc};S:${escWifi(ssid)};${enc !== "nopass" ? `P:${escWifi(pass)};` : ""}${hidden ? "H:true;" : ""};`);
    }
    case "email": {
      const to = v(f, "to");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return fail("Enter a valid email address");
      const q = [v(f, "subject") ? `subject=${encodeURIComponent(v(f, "subject"))}` : null, v(f, "body") ? `body=${encodeURIComponent(v(f, "body"))}` : null].filter(Boolean).join("&");
      return ok(`mailto:${to}${q ? `?${q}` : ""}`);
    }
    case "phone": {
      const phone = toPhone(v(f, "phone"));
      return phone ? ok(`tel:${phone}`) : fail("Enter a valid phone number");
    }
    case "location": {
      const lat = Number(v(f, "lat"));
      const lng = Number(v(f, "lng"));
      if (v(f, "lat") || v(f, "lng")) {
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return fail("Latitude must be −90…90 and longitude −180…180");
        return ok(`https://maps.google.com/?q=${lat},${lng}`);
      }
      const place = v(f, "place");
      return place ? ok(`https://maps.google.com/?q=${encodeURIComponent(place)}`) : fail("Enter an address or coordinates");
    }
    case "payment": {
      const pa = v(f, "upiId");
      if (!UPI_ID_RE.test(pa)) return fail("Enter a valid UPI ID, e.g. name@okaxis");
      const amount = v(f, "amount");
      if (amount && !/^\d{1,7}(\.\d{1,2})?$/.test(amount)) return fail("Amount must be a number like 499 or 499.50");
      const params = [`pa=${encodeURIComponent(pa)}`, v(f, "name") ? `pn=${encodeURIComponent(v(f, "name"))}` : null, amount ? `am=${amount}` : null, "cu=INR", v(f, "note") ? `tn=${encodeURIComponent(v(f, "note"))}` : null].filter(Boolean);
      return ok(`upi://pay?${params.join("&")}`);
    }
    case "event": {
      const title = v(f, "title");
      if (!title) return fail("Enter the event name");
      const start = toICalLocal(v(f, "start"));
      if (!start) return fail("Choose the start date and time");
      const end = v(f, "end") ? toICalLocal(v(f, "end")) : null;
      if (end && end <= start) return fail("End must be after the start");
      const lines = ["BEGIN:VEVENT", `SUMMARY:${escVText(title)}`, `DTSTART:${start}`, end ? `DTEND:${end}` : null, v(f, "location") ? `LOCATION:${escVText(v(f, "location"))}` : null, v(f, "description") ? `DESCRIPTION:${escVText(v(f, "description"))}` : null, "END:VEVENT"];
      return ok(lines.filter(Boolean).join("\n"));
    }
    case "app": {
      const android = v(f, "android") ? toHttpUrl(v(f, "android")) : null;
      const ios = v(f, "ios") ? toHttpUrl(v(f, "ios")) : null;
      if (v(f, "android") && (!android || !(APP_HOSTS.android as readonly string[]).includes(hostOf(android)))) return fail("Android link must be a play.google.com link");
      if (v(f, "ios") && (!ios || !(APP_HOSTS.ios as readonly string[]).includes(hostOf(ios)))) return fail("iPhone link must be an apps.apple.com link");
      if (!android && !ios) return fail("Add the Google Play and/or App Store link");
      if (android && !ios) return ok(android);
      if (ios && !android) return ok(ios);
      // Both: one smart link on our domain that opens the right store for the phone.
      return ok(`${origin}/api/qr/app?a=${encodeURIComponent(android!)}&i=${encodeURIComponent(ios!)}`);
    }
    case "text": {
      const text = f.text ?? "";
      return text.trim() ? ok(text) : fail("Enter the text");
    }
  }
}

export const QR_TYPES: QrTypeDef[] = [
  { type: "business", label: "Business", hint: "Your business website or booking page", fields: [{ name: "url", label: "Business link", type: "url", placeholder: "https://laptoprefix.in", required: true }] },
  { type: "profile", label: "Personal profile", hint: "Your digital profile page", fields: [{ name: "url", label: "Profile link", type: "url", required: true }] },
  { type: "social", label: "Social media", hint: "Opens a social profile", fields: [{ name: "platform", label: "Platform", type: "select", options: [{ value: "instagram", label: "Instagram" }, { value: "youtube", label: "YouTube" }, { value: "facebook", label: "Facebook" }, { value: "linkedin", label: "LinkedIn" }, { value: "x", label: "X (Twitter)" }, { value: "telegram", label: "Telegram" }] }, { name: "handle", label: "Handle or link", placeholder: "@laptoprefix", required: true }] },
  { type: "website", label: "Website", hint: "Any web page", fields: [{ name: "url", label: "Web address", type: "url", placeholder: "https://", required: true }] },
  { type: "whatsapp", label: "WhatsApp", hint: "Starts a chat, optionally with a message", fields: [{ name: "phone", label: "WhatsApp number", type: "tel", placeholder: "98765 43210", required: true }, { name: "message", label: "Pre-filled message", type: "textarea" }] },
  { type: "vcard", label: "Contact (vCard)", hint: "Saves a contact to the phone", fields: [{ name: "firstName", label: "First name" }, { name: "lastName", label: "Last name" }, { name: "org", label: "Company" }, { name: "title", label: "Job title" }, { name: "phone", label: "Phone", type: "tel" }, { name: "email", label: "Email", type: "email" }, { name: "website", label: "Website", type: "url" }, { name: "address", label: "Address" }, { name: "note", label: "Note", type: "textarea" }] },
  { type: "wifi", label: "Wi-Fi", hint: "Joins a Wi-Fi network", fields: [{ name: "ssid", label: "Network name (SSID)", required: true }, { name: "encryption", label: "Security", type: "select", options: [{ value: "WPA", label: "WPA/WPA2/WPA3" }, { value: "WEP", label: "WEP" }, { value: "nopass", label: "No password" }] }, { name: "password", label: "Password", type: "password" }, { name: "hidden", label: "Hidden network", type: "select", options: [{ value: "false", label: "No" }, { value: "true", label: "Yes" }] }] },
  { type: "email", label: "Email", hint: "Opens a new email", fields: [{ name: "to", label: "To", type: "email", required: true }, { name: "subject", label: "Subject" }, { name: "body", label: "Message", type: "textarea" }] },
  { type: "phone", label: "Phone number", hint: "Calls a number", fields: [{ name: "phone", label: "Phone", type: "tel", required: true }] },
  { type: "location", label: "Location", hint: "Opens a place in Maps", fields: [{ name: "place", label: "Address or place", placeholder: "LAPTOPREFIX, Hyderabad" }, { name: "lat", label: "Latitude (optional)", type: "number" }, { name: "lng", label: "Longitude (optional)", type: "number" }] },
  { type: "payment", label: "Payment (UPI)", hint: "Opens any UPI app to pay", fields: [{ name: "upiId", label: "UPI ID", placeholder: "name@okaxis", required: true }, { name: "name", label: "Payee name" }, { name: "amount", label: "Amount (₹, optional)", type: "number" }, { name: "note", label: "Note" }] },
  { type: "event", label: "Event", hint: "Adds an event to the calendar", fields: [{ name: "title", label: "Event name", required: true }, { name: "start", label: "Starts", type: "datetime-local", required: true }, { name: "end", label: "Ends", type: "datetime-local" }, { name: "location", label: "Location" }, { name: "description", label: "Details", type: "textarea" }] },
  { type: "app", label: "App download", hint: "Opens Google Play or the App Store", fields: [{ name: "android", label: "Google Play link", type: "url", placeholder: "https://play.google.com/store/apps/details?id=…" }, { name: "ios", label: "App Store link", type: "url", placeholder: "https://apps.apple.com/…" }] },
  { type: "text", label: "Custom text", hint: "Any text", fields: [{ name: "text", label: "Text", type: "textarea", required: true }] },
];
