import type { PublicProfile } from "@/lib/public/profile";

export interface WorkingHourEntry {
  day: number;
  open: boolean;
  from: string;
  to: string;
}

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
}

/**
 * Verified business details supplied by Rajesh Laptop Repairs, Karimnagar.
 * Admin Settings in Firestore override these values when edited by the owner.
 * Shop number (10 or 11) is intentionally editable and flagged for confirmation until verified.
 */
export const BUSINESS_DEFAULTS = {
  name: "Rajesh Laptop Repairs",
  category: "Laptop Repair & Computer Repair Services",
  locationLabel: "Karimnagar, Telangana, India",
  website: "https://laptoprefix.in",
  timezone: "Asia/Kolkata",
  coordinates: {
    latitude: 18.436719,
    longitude: 79.12316,
  } as const satisfies GeoCoordinates,
  coordinatesLabel: "18.436719, 79.123160",
  streetAddress: "Ground Floor, Sai Shikara Plaza, Vemulawada Road, beside Jafri Masjid Lane, near Geetha Bhavan, Mukarampura",
  landmark: "beside Jafri Masjid Lane, near Geetha Bhavan",
  city: "Karimnagar",
  state: "Telangana",
  pincode: "505001",
  country: "India",
  fullAddress: "Ground Floor, Sai Shikara Plaza, Vemulawada Road, beside Jafri Masjid Lane, near Geetha Bhavan, Mukarampura, Karimnagar, Telangana – 505001, India",
  shopNumberPlaceholder: "Shop No. 10 / 11",
  phones: ["+919182457516", "+918184827166", "+919959128316"] as const,
  whatsappNumber: "+919182457516",
  hoursLabel: "Monday – Sunday, 10:00 AM – 10:00 PM (IST)",
  workingHours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: true, from: "10:00", to: "22:00" })) as WorkingHourEntry[],
  youtubeUrl: "https://www.youtube.com/@Rajeshlaptoprepairs",
  facebookName: "Rajesh Laptop Repair",
  mapUrl: "https://www.google.com/maps?q=18.436719,79.123160",
  directionsUrl: "https://www.google.com/maps/dir/?api=1&destination=18.436719,79.123160",
  defaultMapEmbedUrl: "https://www.google.com/maps?q=18.436719,79.123160&z=17&output=embed",
  brands: ["Dell", "HP", "Lenovo", "ASUS", "Acer", "MSI", "Apple MacBook"] as const,
} as const;

export interface ResolvedBusinessInfo {
  businessName: string;
  tagline: string | null;
  timezone: string;
  hoursLabel: string;
  coordinates: GeoCoordinates;
  coordinatesLabel: string;
  shopNumber: string | null;
  shopNumberConfirmed: boolean;
  streetAddress: string;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  fullAddress: string;
  phones: string[];
  primaryPhone: string;
  whatsappNumber: string;
  email: string | null;
  mapUrl: string;
  directionsUrl: string;
  mapEmbedUrl: string | null;
  youtubeUrl: string;
  facebookUrl: string | null;
  facebookName: string;
  /** Configured social profiles only, in display order (WhatsApp from the business number). */
  socialLinks: { key: "instagram" | "youtube" | "facebook" | "linkedin" | "x" | "telegram" | "whatsapp"; url: string }[];
  workingHours: WorkingHourEntry[];
  warrantyDays: number | null;
}

/**
 * Merges live Firestore Admin Settings over verified business defaults.
 * Uses verified GPS coordinates (18.436719, 79.123160) and Asia/Kolkata working hours.
 */
export function resolveBusinessInfo(profile: PublicProfile | null): ResolvedBusinessInfo {
  const p = profile?.configured ? profile : null;
  const shopNumber = p?.shopNumber?.trim() || null;
  const shopNumberConfirmed = Boolean(p?.shopNumberConfirmed && shopNumber);

  const phonesRaw = p
    ? [p.phone, p.alternatePhone, p.thirdPhone].filter((x): x is string => Boolean(x))
    : [...BUSINESS_DEFAULTS.phones];
  const phones = Array.from(new Set(phonesRaw.length ? phonesRaw : [...BUSINESS_DEFAULTS.phones]));

  const streetAddress = p?.address
    ? [shopNumberConfirmed ? shopNumber : null, p.streetAddress || p.address].filter(Boolean).join(", ")
    : BUSINESS_DEFAULTS.streetAddress;

  const fullAddress = p?.address
    ? p.address
    : BUSINESS_DEFAULTS.fullAddress;

  return {
    businessName: p?.businessName || BUSINESS_DEFAULTS.name,
    tagline: p?.tagline ?? null,
    timezone: BUSINESS_DEFAULTS.timezone,
    hoursLabel: BUSINESS_DEFAULTS.hoursLabel,
    coordinates: BUSINESS_DEFAULTS.coordinates,
    coordinatesLabel: BUSINESS_DEFAULTS.coordinatesLabel,
    // An unconfirmed shop number is never shown publicly.
    shopNumber: shopNumberConfirmed ? shopNumber : null,
    shopNumberConfirmed,
    streetAddress,
    landmark: p?.landmark ?? BUSINESS_DEFAULTS.landmark,
    city: p?.city || BUSINESS_DEFAULTS.city,
    state: p?.state || BUSINESS_DEFAULTS.state,
    pincode: p?.pincode || BUSINESS_DEFAULTS.pincode,
    fullAddress,
    phones,
    primaryPhone: phones[0] ?? BUSINESS_DEFAULTS.phones[0],
    whatsappNumber: p?.whatsappNumber || phones[0] || BUSINESS_DEFAULTS.whatsappNumber,
    email: p?.email ?? null,
    mapUrl: p?.mapUrl || BUSINESS_DEFAULTS.mapUrl,
    directionsUrl: p?.mapUrl || BUSINESS_DEFAULTS.directionsUrl,
    mapEmbedUrl: p?.mapEmbedUrl ?? BUSINESS_DEFAULTS.defaultMapEmbedUrl,
    youtubeUrl: p?.youtubeUrl || BUSINESS_DEFAULTS.youtubeUrl,
    facebookUrl: p?.facebookUrl ?? null,
    facebookName: BUSINESS_DEFAULTS.facebookName,
    socialLinks: (
      [
        ["instagram", p?.instagramUrl],
        ["youtube", p?.youtubeUrl || BUSINESS_DEFAULTS.youtubeUrl],
        ["facebook", p?.facebookUrl],
        ["linkedin", p?.linkedinUrl],
        ["x", p?.xUrl],
        ["telegram", p?.telegramUrl],
        ["whatsapp", `https://wa.me/${(p?.whatsappNumber || phones[0] || BUSINESS_DEFAULTS.whatsappNumber).replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}`],
      ] as const
    )
      .filter(([, url]) => typeof url === "string" && /^https:\/\//.test(url))
      .map(([key, url]) => ({ key, url: url as string })),
    workingHours: p?.workingHours?.length === 7 ? p.workingHours : BUSINESS_DEFAULTS.workingHours,
    warrantyDays: profile?.warrantyDays ?? null,
  };
}

/** Formats 24-hour HH:MM into readable 12-hour format (e.g., 09:00 -> 9:00 AM). */
export function formatTime12h(hm: string): string {
  const [hStr, mStr] = hm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hm;
  const suffix = h >= 12 ? "PM" : "AM";
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** Computes live open/closed status in Asia/Kolkata timezone from workingHours. */
export function getOpenStatusIST(workingHours: WorkingHourEntry[], now: Date = new Date()): { isOpen: boolean; todayLabel: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const weekday = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
  const hour = parts.find((p) => p.type === "hour")?.value ?? "09";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  const dayIndex = weekdayMap[weekday] ?? 1;
  const currentHm = `${hour === "24" ? "00" : hour}:${minute}`;

  const entry = workingHours.find((w) => w.day === dayIndex);
  if (!entry || !entry.open) {
    return { isOpen: false, todayLabel: "Closed today" };
  }
  const isOpen = currentHm >= entry.from && currentHm < entry.to;
  return {
    isOpen,
    todayLabel: `${formatTime12h(entry.from)} – ${formatTime12h(entry.to)} IST`,
  };
}

/** Builds a clean https://wa.me link from any Indian or E.164 phone number. */
export function whatsappUrl(phone: string, text?: string): string {
  const digits = phone.replace(/\D/g, "");
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const base = `https://wa.me/${normalized}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

export const telHref = (phone: string): string => `tel:${phone.startsWith("+") ? phone : `+91${phone}`}`;
export const waHref = whatsappUrl;
export const prettyPhone = (phone: string): string => {
  const d = phone.replace(/[^\d]/g, "").slice(-10);
  return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : phone;
};
