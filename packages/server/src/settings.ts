import { COLLECTIONS, DEFAULT_ID_PREFIXES, NOTIFICATION_EVENTS, SETTINGS_DOC, TIME_SLOTS } from "@lsc/constants";
import type { BusinessSettingsDoc } from "@lsc/shared-types";
import type { Transaction } from "firebase-admin/firestore";
import { db } from "./firebase";

export const DEFAULT_SETTINGS: BusinessSettingsDoc = {
  profile: null,
  workingHours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: day !== 0, from: "10:00", to: "20:00" })),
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
  attendance: { shiftStart: "10:00", graceMinutes: 15 },
  automation: Object.fromEntries(NOTIFICATION_EVENTS.map((e) => [e, true])),
  invoiceTerms: null,
};

export function settingsRef() {
  return db().collection(COLLECTIONS.businessSettings).doc(SETTINGS_DOC);
}

export function mergeSettings(data: Partial<BusinessSettingsDoc> | undefined): BusinessSettingsDoc {
  return {
    ...DEFAULT_SETTINGS,
    ...data,
    booking: { ...DEFAULT_SETTINGS.booking, ...data?.booking },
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
