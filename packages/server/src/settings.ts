import { COLLECTIONS, DEFAULT_ID_PREFIXES, NOTIFICATION_EVENTS, SETTINGS_DOC, TIME_SLOTS } from "@lsc/constants";
import type { BusinessSettingsDoc } from "@lsc/shared-types";
import type { Transaction } from "firebase-admin/firestore";
import { db } from "./firebase";

export const DEFAULT_SETTINGS: BusinessSettingsDoc = {
  profile: null,
  workingHours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: true, from: "10:00", to: "22:00" })),
  holidays: [],
  booking: { maxPerSlot: 4, maxDaysAhead: 30, slots: [...TIME_SLOTS] },
  numbering: {
    booking: DEFAULT_ID_PREFIXES.booking,
    service: DEFAULT_ID_PREFIXES.service,
    dealer: DEFAULT_ID_PREFIXES.dealer,
    submission: DEFAULT_ID_PREFIXES.submission,
    invoice: DEFAULT_ID_PREFIXES.invoice,
    payment: DEFAULT_ID_PREFIXES.payment,
    estimate: DEFAULT_ID_PREFIXES.estimate,
  },
  tax: { gstRateBps: 1800, pricesIncludeTax: false, taxLabel: "GST" },
  warranty: { defaultDays: 90, terms: null },
  payments: { allowAdvance: false, methods: ["cash", "upi", "bank_transfer", "card"] },
  attendance: {
    shiftStart: "10:00",
    shiftEnd: "22:00", // 12-hour standard working day
    graceMinutes: 15,
    earlyLeaveGraceMinutes: 15,
    halfDayBelowHours: 6,
    monthlyWorkingDays: 26,
    weeklyOffDays: [0], // Sunday
    includeNationalHolidays: true,
    workingOnHolidays: [],
    extraHolidays: [],
  },
  automation: Object.fromEntries(NOTIFICATION_EVENTS.map((e) => [e, true])),
  invoiceTerms: null,
};

export function settingsRef() {
  return db().collection(COLLECTIONS.businessSettings).doc(SETTINGS_DOC);
}

const BOOKABLE_SLOTS = new Set<string>(TIME_SLOTS);

/** Stored booking settings are admin-editable; fall back to safe defaults for any malformed value. */
function sanitizeBooking(raw: Partial<BusinessSettingsDoc["booking"]> | undefined): BusinessSettingsDoc["booking"] {
  const merged = { ...DEFAULT_SETTINGS.booking, ...(raw && typeof raw === "object" ? raw : {}) };
  const slots = Array.isArray(merged.slots) ? merged.slots.filter((s): s is string => typeof s === "string" && BOOKABLE_SLOTS.has(s)) : [];
  const maxPerSlot = Number.isInteger(merged.maxPerSlot) && merged.maxPerSlot > 0 ? merged.maxPerSlot : DEFAULT_SETTINGS.booking.maxPerSlot;
  const maxDaysAhead = Number.isInteger(merged.maxDaysAhead) && merged.maxDaysAhead > 0 ? merged.maxDaysAhead : DEFAULT_SETTINGS.booking.maxDaysAhead;
  return { ...merged, slots: slots.length ? [...new Set(slots)].sort() : [...DEFAULT_SETTINGS.booking.slots], maxPerSlot, maxDaysAhead };
}

export function mergeSettings(data: Partial<BusinessSettingsDoc> | undefined): BusinessSettingsDoc {
  return {
    ...DEFAULT_SETTINGS,
    ...data,
    holidays: Array.isArray(data?.holidays) ? data.holidays.filter((h): h is string => typeof h === "string") : DEFAULT_SETTINGS.holidays,
    workingHours: Array.isArray(data?.workingHours) && data.workingHours.length ? data.workingHours : DEFAULT_SETTINGS.workingHours,
    booking: sanitizeBooking(data?.booking),
    numbering: { ...DEFAULT_SETTINGS.numbering, ...data?.numbering },
    tax: { ...DEFAULT_SETTINGS.tax, ...data?.tax },
    warranty: { ...DEFAULT_SETTINGS.warranty, ...data?.warranty },
    payments: { ...DEFAULT_SETTINGS.payments, ...data?.payments },
    attendance: { ...DEFAULT_SETTINGS.attendance, ...data?.attendance },
    automation: { ...DEFAULT_SETTINGS.automation, ...data?.automation },
  };
}

export async function getSettings(tx?: Transaction): Promise<BusinessSettingsDoc> {
  const snap = tx ? await tx.get(settingsRef()) : await settingsRef().get();
  return mergeSettings(snap.data() as Partial<BusinessSettingsDoc> | undefined);
}
