import { applyStockMovement, isLowStock, isRuleFailure } from "@lsc/business-rules";
import { COLLECTIONS, type InventoryTxnType } from "@lsc/constants";
import type { InventoryItemDoc } from "@lsc/shared-types";
import { inventoryItemSchema, partsUsageSchema, stockMovementSchema, supplierSchema, updateInventoryItemSchema, type z } from "@lsc/validation";
import { FieldValue, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { deterministicId } from "../crypto";
import { AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { businessDateKey } from "../time";
import { expenseMoneyEntry, postMoney } from "./money";
import { reserveNumber } from "../ids";
import { notifyInApp } from "../notifications/outbox";
import { addTimeline } from "../timeline";
import { loadJob } from "./services";

const items = () => db().collection(COLLECTIONS.inventoryItems);

function requireInventory(ctx: CommandContext) {
  const c = ctx.caller!;
  if (c.role === "admin") return;
  if (c.role !== "staff" || !c.permissions.includes("inventory.manage")) throw forbidden();
}

export async function createInventoryItem(ctx: CommandContext, input: z.output<typeof inventoryItemSchema>) {
  requireInventory(ctx);
  const actor = actorOf(ctx);
  const dup = await items().where("sku", "==", input.sku).limit(1).get();
  if (!dup.empty) throw new AppError("CONFLICT", "An item with this SKU already exists.");
  return db().runTransaction(async (tx) => {
    const number = await reserveNumber(tx, "part", "PRT");
    number.commit();
    const ref = items().doc();
    tx.create(ref, { id: ref.id, code: number.code, ...input, brand: input.brand ?? null, supplierId: input.supplierId ?? null, location: input.location ?? null, stock: 0, reserved: 0, active: true, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), createdBy: actor.uid });
    writeAudit(tx, { action: "inventory.create", actor, targetType: "inventoryItem", targetId: ref.id, summary: `${number.code} ${input.name}`, requestId: ctx.requestId });
    return { itemId: ref.id, code: number.code };
  });
}

export async function updateInventoryItem(ctx: CommandContext, input: z.output<typeof updateInventoryItemSchema>) {
  requireInventory(ctx);
  const actor = actorOf(ctx);
  const { itemId, ...patch } = input;
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(items().doc(itemId));
    if (!snap.exists) throw notFound("Item");
    // Stock quantities are never edited directly — only through movements.
    tx.update(snap.ref, { ...patch, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    writeAudit(tx, { action: "inventory.update", actor, targetType: "inventoryItem", targetId: itemId, summary: "Item details updated", before: snap.data(), after: patch, requestId: ctx.requestId });
    return { itemId };
  });
}

/** WRITE: one transactional stock movement with its immutable history record. */
export function writeMovement(tx: Transaction, ref: DocumentReference, item: InventoryItemDoc, type: InventoryTxnType, quantity: number, o: { serviceId?: string | null; reason?: string | null; unitCostPaise?: number | null; fromReservation?: boolean; actor: ReturnType<typeof actorOf>; id?: string }) {
  const next = applyStockMovement({ stock: item.stock, reserved: item.reserved }, type, quantity, { fromReservation: o.fromReservation });
  if (isRuleFailure(next)) throw new AppError("BUSINESS_RULE", next.message, { rule: next.code });
  tx.update(ref, { stock: next.stock, reserved: next.reserved, updatedAt: FieldValue.serverTimestamp() });
  const hRef = o.id ? db().collection(COLLECTIONS.inventoryTransactions).doc(o.id) : db().collection(COLLECTIONS.inventoryTransactions).doc();
  tx.create(hRef, { id: hRef.id, itemId: item.id, itemName: item.name, type, quantity, stockAfter: next.stock, reservedAfter: next.reserved, serviceId: o.serviceId ?? null, reason: o.reason ?? null, unitCostPaise: o.unitCostPaise ?? null, actor: o.actor, createdAt: FieldValue.serverTimestamp() });
  if (!isLowStock(item) && isLowStock({ ...item, ...next })) {
    notifyInApp(tx, { recipientRole: "admin", title: `Low stock: ${item.name}`, body: `${next.stock - next.reserved} available (minimum ${item.minStock})`, link: "/admin/inventory" });
  }
  return next;
}

export async function recordStockMovement(ctx: CommandContext, input: z.output<typeof stockMovementSchema>) {
  const actor = actorOf(ctx);
  const c = ctx.caller!;
  if (input.type === "CONSUME") throw new AppError("VALIDATION_FAILED", "Use 'record parts used' on the service job.");
  if (input.type === "ADJUST" && (c.role !== "admin" || !input.reason)) throw forbidden("Stock adjustments require an admin and a reason.");

  const hasInventoryManage = c.role === "admin" || (c.role === "staff" && c.permissions.includes("inventory.manage"));
  const reservationOnly = input.type === "RESERVE" || input.type === "RELEASE";
  const canTechReserve = reservationOnly && Boolean(input.serviceId) && c.role === "staff" && c.permissions.includes("services.update");
  if (!hasInventoryManage && !canTechReserve) {
    throw forbidden(
      reservationOnly
        ? "Reserving or releasing parts requires inventory management permission or an assigned service job with update access."
        : "Inventory management permission is required for stock changes.",
    );
  }

  const id = deterministicId("stock", input.itemId, input.clientRequestId);
  return db().runTransaction(async (tx) => {
    const existing = await tx.get(db().collection(COLLECTIONS.inventoryTransactions).doc(id));
    if (existing.exists) return { transactionId: id, duplicate: true };
    const snap = await tx.get(items().doc(input.itemId));
    if (!snap.exists) throw notFound("Item");
    if (!hasInventoryManage && canTechReserve && input.serviceId) {
      await loadJob(tx, ctx, input.serviceId, { requireAssignment: true });
    }
    const item = { ...(snap.data() as InventoryItemDoc), id: snap.id };
    // Stock bought with a cost is a business expense (recorded once, with the same id as the movement).
    const purchaseCost = input.type === "STOCK_IN" && input.unitCostPaise ? input.unitCostPaise * Math.abs(input.quantity) : 0;
    const supplier = purchaseCost > 0 && item.supplierId ? await tx.get(db().collection(COLLECTIONS.suppliers).doc(item.supplierId)) : null;
    const next = writeMovement(tx, snap.ref, item, input.type, input.quantity, { ...input, actor, id });
    if (purchaseCost > 0) {
      postMoney(tx, expenseMoneyEntry({ id, date: businessDateKey(ctx.now), category: "parts_purchase", title: `Stock purchase: ${input.quantity} × ${item.name}`, amountPaise: purchaseCost, method: null, vendor: (supplier?.get("name") as string | undefined) ?? null, atMs: ctx.now.getTime() }, actor, "purchase"));
    }
    writeAudit(tx, { action: `inventory.${input.type.toLowerCase()}`, actor, targetType: "inventoryItem", targetId: item.id, summary: `${input.type} ${input.quantity} × ${item.name}`, reason: input.reason ?? null, requestId: ctx.requestId });
    return { transactionId: id, stock: next.stock, reserved: next.reserved, duplicate: false };
  });
}

/** Consume stock for a job: validates stock, updates it transactionally and links the usage to the job. */
export async function recordPartsConsumption(ctx: CommandContext, input: z.output<typeof partsUsageSchema>) {
  const actor = actorOf(ctx);
  const c = ctx.caller!;
  if (c.role !== "admin" && !(c.role === "staff" && c.permissions.includes("services.update"))) throw forbidden();
  return db().runTransaction(async (tx) => {
    const { ref: jobRef, job } = await loadJob(tx, ctx, input.serviceId);
    if (!["REPAIR_IN_PROGRESS", "PARTS_RECEIVED", "REPAIR_PENDING", "TESTING_FAILED"].includes(job.status)) throw new AppError("INVALID_TRANSITION", "Parts can only be recorded during the repair.", { rule: "INVALID_TRANSITION" });
    const snap = await tx.get(items().doc(input.inventoryItemId));
    if (!snap.exists) throw notFound("Item");
    const item = { ...(snap.data() as InventoryItemDoc), id: snap.id };
    writeMovement(tx, snap.ref, item, "CONSUME", input.quantity, { serviceId: job.id, fromReservation: input.fromReservation, unitCostPaise: item.purchaseCostPaise, actor, reason: `Used on ${job.code}` });
    const uRef = db().collection(COLLECTIONS.partsUsage).doc();
    tx.create(uRef, { id: uRef.id, serviceId: job.id, serviceCode: job.code, itemId: item.id, itemName: item.name, sku: item.sku, quantity: input.quantity, unitCostPaise: item.purchaseCostPaise, unitPricePaise: item.sellingPricePaise, technicianId: actor.uid, actor, createdAt: FieldValue.serverTimestamp() });
    tx.update(jobRef, { updatedAt: FieldValue.serverTimestamp() });
    addTimeline(tx, job, { type: "parts", message: `Used ${input.quantity} × ${item.name} (${item.sku})`, visibility: "internal", actor });
    writeAudit(tx, { action: "inventory.consume", actor, targetType: "serviceJob", targetId: job.id, summary: `${input.quantity} × ${item.name} on ${job.code}`, requestId: ctx.requestId });
    return { usageId: uRef.id };
  });
}

export async function createSupplier(ctx: CommandContext, input: z.output<typeof supplierSchema>) {
  requireInventory(ctx);
  const actor = actorOf(ctx);
  const ref = db().collection(COLLECTIONS.suppliers).doc();
  await ref.set({ id: ref.id, ...input, phone: input.phone ?? null, email: input.email ?? null, address: input.address ?? null, notes: input.notes ?? null, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), createdBy: actor.uid });
  return { supplierId: ref.id };
}
