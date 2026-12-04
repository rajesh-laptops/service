import { canTransitionBooking, extractCustomerFirstName, formatProblemSummary, parseClock } from "@lsc/business-rules";
import { APP_NAME, COLLECTIONS, type BookingStatus } from "@lsc/constants";
import type { BookingDoc } from "@lsc/shared-types";
import {
  confirmBookingSchema,
  convertBookingSchema,
  createBookingSchema,
  isRealDateKey,
  reasonedBookingSchema,
  rescheduleBookingSchema,
  updateBookingSchema,
  type z,
} from "@lsc/validation";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import { bookingStatusDelta, bumpDaily, bumpSummary, inc } from "../aggregates";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { deterministicId, trackingUrlFor } from "../crypto";
import { assertRule, AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { reserveNumber, reserveUniqueRepairId } from "../ids";
import { enqueueNotification, notifyInApp } from "../notifications/outbox";
import { enforceRateLimit } from "../ratelimit";
import { getSettings } from "../settings";
import { addDaysKey, businessDateKey, businessMinuteOfDay } from "../time";
import { resolveCustomer, upsertCustomer } from "./customers";
import { createServiceFromSource } from "./services";

const bookings = () => db().collection(COLLECTIONS.bookings);
const ACTIVE_BOOKING: BookingStatus[] = ["NEW", "CONFIRMED", "RESCHEDULE_REQUESTED", "RESCHEDULED"];

function bookingEvent(tx: Transaction, bookingId: string, e: { from: BookingStatus | null; to: BookingStatus | null; message: string; actor: ReturnType<typeof actorOf>; internal?: boolean }) {
  const ref = bookings().doc(bookingId).collection("events").doc();
  tx.create(ref, { id: ref.id, fromStatus: e.from, toStatus: e.to, message: e.message, internal: e.internal ?? false, actor: e.actor, at: FieldValue.serverTimestamp() });
  return ref.id;
}

async function validateSlot(tx: Transaction, date: string, slot: string, excludeBookingId?: string) {
  const settings = await getSettings(tx);
  const today = businessDateKey();
  if (date < today) throw new AppError("BUSINESS_RULE", "The preferred date is in the past.", { rule: "DATE_IN_PAST", fieldErrors: { preferredDate: ["validation.dateInPast"] } });
  if (date > addDaysKey(today, settings.booking.maxDaysAhead)) throw new AppError("BUSINESS_RULE", "Bookings can only be made up to " + settings.booking.maxDaysAhead + " days ahead.", { rule: "DATE_TOO_FAR" });
  if (settings.holidays.includes(date)) throw new AppError("BUSINESS_RULE", "The service center is closed on this date.", { rule: "HOLIDAY" });
  const weekday = new Date(`${date}T12:00:00+05:30`).getUTCDay();
  const hours = settings.workingHours.find((h) => h.day === weekday);
  if (hours && !hours.open) throw new AppError("BUSINESS_RULE", "The service center is closed on this day.", { rule: "CLOSED_DAY" });
  if (!settings.booking.slots.includes(slot)) throw new AppError("BUSINESS_RULE", "This time slot is not available.", { rule: "INVALID_SLOT" });
  if (date === today && parseClock(slot) <= businessMinuteOfDay()) {
    throw new AppError("BUSINESS_RULE", "This time slot has already passed for today. Please choose a later slot or another date.", {
      rule: "SLOT_IN_PAST",
      fieldErrors: { preferredSlot: ["validation.invalidTime"] },
    });
  }
  // Read every booking for the date inside the transaction (single-field index, no composite index needed).
  // Firestore transactions are serializable, so two customers racing for the last place cannot both succeed.
  const day = await tx.get(bookings().where("preferredDate", "==", date).limit(1000));
  const active = day.docs.filter((d) => d.id !== excludeBookingId && ACTIVE_BOOKING.includes(d.get("status") as BookingStatus));
  const count = active.filter((d) => d.get("preferredSlot") === slot).length;
  if (count >= settings.booking.maxPerSlot) throw new AppError("BUSINESS_RULE", "This time slot is fully booked. Please choose another.", { rule: "SLOT_FULL" });
  return { settings, activeOnDate: active };
}

/** Public slot availability for the booking form (counts only — no personal data). */
export type SlotDayReason = "open" | "past" | "too_far" | "holiday" | "closed_day";

/**
 * Real-time slot availability for one IST business date.
 * Reads only `preferredDate ==` (served by Firestore's automatic single-field index, so it needs no
 * composite index) and counts active bookings per slot in memory. Never invents availability:
 * every count comes from stored bookings and the admin-configured settings.
 */
export async function getSlotAvailability(_ctx: CommandContext, input: { date?: string }) {
  const today = businessDateKey();
  const date = input?.date ?? today;
  if (!isRealDateKey(date)) {
    throw new AppError("VALIDATION_FAILED", "Please choose a valid date.", { rule: "INVALID_DATE", fieldErrors: { date: ["validation.invalidDate"] } });
  }
  const settings = await getSettings();
  const weekday = new Date(`${date}T12:00:00+05:30`).getUTCDay();
  const reason: SlotDayReason =
    date < today ? "past"
    : date > addDaysKey(today, settings.booking.maxDaysAhead) ? "too_far"
    : settings.holidays.includes(date) ? "holiday"
    : settings.workingHours.find((h) => h.day === weekday)?.open === false ? "closed_day"
    : "open";
  const closed = reason !== "open";

  const counts: Record<string, number> = {};
  if (!closed) {
    const snap = await bookings().where("preferredDate", "==", date).select("preferredSlot", "status").limit(1000).get();
    for (const d of snap.docs) {
      if (!ACTIVE_BOOKING.includes(d.get("status") as BookingStatus)) continue;
      const slot = d.get("preferredSlot") as string;
      counts[slot] = (counts[slot] ?? 0) + 1;
    }
  }
  const nowMinutes = date === today ? businessMinuteOfDay() : -1;
  const slots = settings.booking.slots.map((slot) => {
    const past = date === today && parseClock(slot) <= nowMinutes;
    const booked = counts[slot] ?? 0;
    return { slot, available: closed || past ? 0 : Math.max(0, settings.booking.maxPerSlot - booked), past };
  });
  const upcoming = slots.filter((s) => !s.past);
  return {
    date,
    closed,
    reason,
    /** Every remaining slot today/that day is taken by real bookings. */
    fullyBooked: !closed && upcoming.length > 0 && upcoming.every((s) => s.available <= 0),
    /** No slots remain for the day (e.g. today after the last slot time). */
    noSlotsLeft: !closed && upcoming.length === 0,
    slots,
  };
}

export async function createBooking(ctx: CommandContext, input: z.output<typeof createBookingSchema>) {
  await enforceRateLimit("booking:ip", ctx.ip ?? "unknown", 20, 3600);
  await enforceRateLimit("booking:phone", input.phone, 5, 86400);
  const caller = ctx.caller;
  if (input.images.length) {
    if (!caller || (caller.role !== "admin" && caller.role !== "staff")) throw forbidden("Attachments are managed by service center staff.");
  }

  const id = deterministicId("booking", input.phone, input.clientRequestId);
  const ref = bookings().doc(id);
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    if (existing.exists) {
      return {
        bookingId: id,
        code: existing.get("code") as string,
        repairId: (existing.get("repairId") as string | undefined) ?? null,
        duplicate: true,
      };
    }
    const { settings, activeOnDate } = await validateSlot(tx, input.preferredDate, input.preferredSlot);
    if (activeOnDate.some((d) => d.get("customerPhone") === input.phone)) throw new AppError("CONFLICT", "You already have a booking on this date.", { rule: "DUPLICATE_BOOKING" });
    const customer = await resolveCustomer(tx, input.phone);
    const number = await reserveNumber(tx, "booking", settings.numbering.booking);
    const repairIdReservation = await reserveUniqueRepairId(tx, "booking");
    const repairId = repairIdReservation.repairId;

    number.commit();
    repairIdReservation.commit(id);
    const c = upsertCustomer(tx, customer, { name: input.name, phone: input.phone, email: input.email ?? null, locale: input.preferredLocale, consent: input.whatsappConsent, consentSource: "booking_form" }, { bookings: 1 });
    const doc = {
      id,
      code: number.code,
      repairId,
      serviceType: input.serviceType,
      customerId: c.id,
      customerName: input.name,
      customerPhone: input.phone,
      customerEmail: input.email ?? null,
      laptop: { brand: input.brand, model: input.model, serialNumber: input.serialNumber ?? null },
      problemCategory: input.problemCategory,
      description: input.description,
      preferredDate: input.preferredDate,
      preferredSlot: input.preferredSlot,
      preferredLocale: input.preferredLocale,
      whatsappConsent: input.whatsappConsent,
      notes: input.notes ?? null,
      images: input.images,
      status: "NEW" as const,
      assignedStaffId: null,
      serviceId: null,
      serviceCode: null,
      cancellationReason: null,
      clientRequestId: input.clientRequestId,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      createdBy: caller?.uid ?? null,
    };
    tx.create(ref, doc);
    bookingEvent(tx, id, { from: null, to: "NEW", message: "Booking received", actor });
    bumpSummary(tx, { ...bookingStatusDelta(null, "NEW"), totals: { bookings: inc(1) } });
    bumpDaily(tx, { bookings: 1 });
    writeAudit(tx, { action: "booking.create", actor, targetType: "booking", targetId: id, summary: `Booking ${number.code} (${repairId}) created`, requestId: ctx.requestId });
    notifyInApp(tx, { recipientRole: "admin", title: `New booking ${number.code}`, body: `${input.name} · ${input.brand} ${input.model} · ${input.preferredDate} ${input.preferredSlot} · Repair ID ${repairId}`, link: `/admin/bookings?id=${id}` });
    {
      const customerFirstName = extractCustomerFirstName(input.name);
      const laptopLabel = `${input.brand} ${input.model}`;
      const problemSummary = formatProblemSummary(input.description, 80);
      const bookingDateSlot = `${input.preferredDate} at ${input.preferredSlot}`;
      const trackingUrl = trackingUrlFor(repairId);
      enqueueNotification(tx, {
        dedupeKey: `booking_received:${id}`,
        event: "booking_received",
        recipientPhone: input.phone,
        customerId: c.id,
        bookingId: id,
        locale: input.preferredLocale,
        variables: {
          customer_first_name: customerFirstName,
          repair_id: repairId,
          laptop: laptopLabel,
          problem_summary: problemSummary,
          booking_date_slot: bookingDateSlot,
          tracking_url: trackingUrl,
          // Backward-compatible keys for any previously approved custom Meta template
          customer_name: input.name,
          booking_code: number.code,
          date: input.preferredDate,
          slot: input.preferredSlot,
          business_name: settings.profile?.businessName ?? APP_NAME,
        },
      });
    }
    return { bookingId: id, code: number.code, repairId, duplicate: false };
  });
}

async function loadBookingForUpdate(tx: Transaction, ctx: CommandContext, bookingId: string, opts: { allowOwner?: boolean } = {}) {
  const ref = bookings().doc(bookingId);
  const snap = await tx.get(ref);
  if (!snap.exists) throw notFound("Booking");
  const b = snap.data() as BookingDoc;
  const caller = ctx.caller!;
  if (caller.role === "customer") {
    if (!opts.allowOwner || b.customerId !== caller.customerId) throw notFound("Booking");
  }
  return { ref, b };
}

async function transitionBooking(ctx: CommandContext, bookingId: string, to: BookingStatus, message: string, opts: { allowOwner?: boolean; recovery?: boolean; patch?: Record<string, unknown>; notify?: "booking_confirmed" | "booking_rescheduled"; reason?: string } = {}) {
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref, b } = await loadBookingForUpdate(tx, ctx, bookingId, opts);
    if (opts.patch?.preferredDate) await validateSlot(tx, opts.patch.preferredDate as string, opts.patch.preferredSlot as string, bookingId);
    const settings = opts.notify ? await getSettings(tx) : null;
    assertRule(canTransitionBooking(b.status, to, opts.recovery));
    tx.update(ref, { status: to, ...opts.patch, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    const eventId = bookingEvent(tx, bookingId, { from: b.status, to, message, actor });
    bumpSummary(tx, bookingStatusDelta(b.status, to));
    writeAudit(tx, { action: `booking.${to.toLowerCase()}`, actor, targetType: "booking", targetId: bookingId, summary: `${b.code}: ${b.status} → ${to}`, reason: opts.reason ?? null, requestId: ctx.requestId });
    if (opts.notify) {
      {
        enqueueNotification(tx, {
          dedupeKey: `${opts.notify}:${bookingId}:${eventId}`,
          event: opts.notify,
          recipientPhone: b.customerPhone,
          customerId: b.customerId,
          bookingId,
          locale: b.preferredLocale,
          variables: {
            customer_name: b.customerName,
            booking_code: b.code,
            repair_id: b.repairId ?? b.code,
            date: (opts.patch?.preferredDate as string) ?? b.preferredDate,
            slot: (opts.patch?.preferredSlot as string) ?? b.preferredSlot,
            business_name: settings?.profile?.businessName ?? APP_NAME,
          },
        });
      }
    }
    if (ctx.caller?.role === "customer") notifyInApp(tx, { recipientRole: "admin", title: `Booking ${b.code} updated by customer`, body: message, link: `/admin/bookings?id=${bookingId}` });
    return { bookingId, status: to };
  });
}

export const confirmBooking = (ctx: CommandContext, i: z.output<typeof confirmBookingSchema>) =>
  transitionBooking(ctx, i.bookingId, "CONFIRMED", i.note ? `Booking confirmed — ${i.note}` : "Booking confirmed", { notify: "booking_confirmed" });

export const rescheduleBooking = (ctx: CommandContext, i: z.output<typeof rescheduleBookingSchema>) =>
  transitionBooking(ctx, i.bookingId, "RESCHEDULED", `Rescheduled to ${i.preferredDate} ${i.preferredSlot}: ${i.reason}`, {
    patch: { preferredDate: i.preferredDate, preferredSlot: i.preferredSlot },
    notify: "booking_rescheduled",
    reason: i.reason,
  });

/** Customer asks for a new date; staff then reschedules. */
export const requestBookingReschedule = (ctx: CommandContext, i: z.output<typeof rescheduleBookingSchema>) =>
  transitionBooking(ctx, i.bookingId, "RESCHEDULE_REQUESTED", `Customer requested ${i.preferredDate} ${i.preferredSlot}: ${i.reason}`, {
    allowOwner: true,
    patch: { requestedDate: i.preferredDate, requestedSlot: i.preferredSlot },
    reason: i.reason,
  });

export const cancelBooking = (ctx: CommandContext, i: z.output<typeof reasonedBookingSchema>) =>
  transitionBooking(ctx, i.bookingId, "CUSTOMER_CANCELLED", `Cancelled: ${i.reason}`, { allowOwner: true, patch: { cancellationReason: i.reason }, reason: i.reason });

export const rejectBooking = (ctx: CommandContext, i: z.output<typeof reasonedBookingSchema>) =>
  transitionBooking(ctx, i.bookingId, "REJECTED", `Rejected: ${i.reason}`, { patch: { cancellationReason: i.reason }, reason: i.reason });

/** Authorized recovery of a cancelled/rejected booking (Admin, mandatory reason, audited). */
export const restoreBooking = (ctx: CommandContext, i: z.output<typeof reasonedBookingSchema>) =>
  transitionBooking(ctx, i.bookingId, "NEW", `Restored: ${i.reason}`, { recovery: true, patch: { cancellationReason: null }, reason: i.reason });

export async function updateBooking(ctx: CommandContext, input: z.output<typeof updateBookingSchema>) {
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const { ref, b } = await loadBookingForUpdate(tx, ctx, input.bookingId);
    if (input.assignedStaffId) {
      const staff = await tx.get(db().collection(COLLECTIONS.users).doc(input.assignedStaffId));
      if (!staff.exists || staff.get("role") !== "staff" || staff.get("status") !== "active") throw new AppError("BUSINESS_RULE", "Select an active staff member.", { rule: "INVALID_STAFF" });
    }
    const patch: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid };
    if (input.assignedStaffId !== undefined) patch.assignedStaffId = input.assignedStaffId;
    tx.update(ref, patch);
    if (input.internalNote) {
      const noteRef = ref.collection("internalNotes").doc();
      tx.create(noteRef, { id: noteRef.id, note: input.internalNote, actor, at: FieldValue.serverTimestamp() });
    }
    bookingEvent(tx, input.bookingId, { from: null, to: null, message: input.assignedStaffId !== undefined ? "Staff assignment updated" : "Internal note added", actor, internal: true });
    writeAudit(tx, { action: "booking.update", actor, targetType: "booking", targetId: input.bookingId, summary: `${b.code} updated`, requestId: ctx.requestId });
    return { bookingId: input.bookingId };
  });
}

/**
 * Convert a booking into a service job. The job starts at SERVICE_CREATED and still requires the
 * laptop to be physically received and the intake checklist to be completed.
 */
export async function convertBookingToService(ctx: CommandContext, input: z.output<typeof convertBookingSchema>) {
  return createServiceFromSource(ctx, { kind: "booking", bookingId: input.bookingId, assignedTechnicianId: input.assignedStaffId });
}
