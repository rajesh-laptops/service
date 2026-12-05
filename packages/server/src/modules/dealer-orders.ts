import { COLLECTIONS, DEFAULT_DEALER_PERMISSIONS, type DealerOrderStatus, type DealerPermission } from "@lsc/constants";
import type { DealerOrderDoc, DealerProfile, InventoryItemDoc, RefurbishedListingDoc } from "@lsc/shared-types";
import type {
  createDealerOrderSchema,
  quoteDealerOrderSchema,
  respondDealerOrderSchema,
  updateDealerOrderStatusSchema,
  z,
} from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { deterministicId } from "../crypto";
import { AppError, forbidden, notFound } from "../errors";
import { db } from "../firebase";
import { reserveNumber } from "../ids";
import { notifyInApp } from "../notifications/outbox";

const orders = () => db().collection(COLLECTIONS.dealerOrders);
const dealers = () => db().collection(COLLECTIONS.dealerProfiles);

function hasDealerPermission(dealer: Partial<DealerProfile> | undefined, perm: DealerPermission): boolean {
  if (!dealer) return false;
  if (Array.isArray(dealer.dealerPermissions)) {
    return dealer.dealerPermissions.includes(perm);
  }
  return DEFAULT_DEALER_PERMISSIONS.includes(perm);
}

export async function createDealerOrder(ctx: CommandContext, input: z.output<typeof createDealerOrderSchema>) {
  const caller = ctx.caller!;
  if (caller.role !== "dealer" || !caller.dealerId) throw forbidden("Only active dealer accounts may place dealer orders.");
  const actor = actorOf(ctx);
  const id = deterministicId("dealer-order", caller.dealerId, input.clientRequestId);

  return db().runTransaction(async (tx) => {
    const existing = await tx.get(orders().doc(id));
    if (existing.exists) {
      return { orderId: id, code: existing.get("code") as string, duplicate: true };
    }

    const dealerSnap = await tx.get(dealers().doc(caller.dealerId!));
    if (!dealerSnap.exists) throw notFound("Dealer profile");
    const dealer = dealerSnap.data() as DealerProfile;
    if (dealer.status !== "active") throw forbidden("Your dealer account is not active.");
    if (!hasDealerPermission(dealer, "dealer.orders.create")) {
      throw forbidden("Your dealer account does not have permission to place orders.");
    }

    let itemTitle = input.itemTitle.trim();
    let sku = input.sku?.trim() || null;
    let listUnitPricePaise: number | null = null;

    if (input.kind === "refurbished" && input.itemId) {
      const refSnap = await tx.get(db().collection(COLLECTIONS.refurbishedListings).doc(input.itemId));
      if (!refSnap.exists) throw notFound("Catalogue laptop");
      const listing = refSnap.data() as RefurbishedListingDoc;
      if (listing.status !== "available") {
        throw new AppError("BUSINESS_RULE", "This laptop listing is no longer available for purchase.");
      }
      const specs = [listing.processor, listing.ramGb ? `${listing.ramGb}GB RAM` : null, listing.storage].filter(Boolean).join(", ");
      itemTitle = specs ? `${listing.brand} ${listing.model} (${specs})` : `${listing.brand} ${listing.model}`;
      listUnitPricePaise = listing.pricePaise;
    } else if (input.kind === "inventory_part" && input.itemId) {
      const invSnap = await tx.get(db().collection(COLLECTIONS.inventoryItems).doc(input.itemId));
      if (!invSnap.exists) throw notFound("Inventory part");
      const item = invSnap.data() as InventoryItemDoc;
      if (!item.active) {
        throw new AppError("BUSINESS_RULE", "This inventory item is currently inactive.");
      }
      itemTitle = item.name;
      sku = item.sku;
      listUnitPricePaise = item.sellingPricePaise;
    }

    const num = await reserveNumber(tx, "dealerOrder", "ORD", ctx.now);
    const ref = orders().doc(id);
    const discountBps = Math.max(0, Math.min(10000, dealer.discountBps ?? 0));
    const suggestedUnitPaise =
      listUnitPricePaise !== null ? Math.round((listUnitPricePaise * (10000 - discountBps)) / 10000) : null;

    num.commit();
    tx.create(ref, {
      id,
      code: num.code,
      dealerId: caller.dealerId,
      dealerName: dealer.businessName,
      kind: input.kind,
      itemId: input.itemId ?? null,
      itemTitle,
      sku,
      quantity: input.quantity,
      requestedNotes: input.requestedNotes?.trim() || null,
      listUnitPricePaise: suggestedUnitPaise,
      quotedUnitPricePaise: null,
      quotedTotalPaise: null,
      quoteNotes: null,
      status: "REQUESTED" satisfies DealerOrderStatus,
      paymentStatus: "UNPAID",
      invoiceRef: null,
      statusNote: null,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    });

    notifyInApp(tx, {
      recipientRole: "admin",
      title: `New dealer purchase request ${num.code}`,
      body: `${dealer.businessName} requested ${input.quantity} × ${itemTitle}.`,
      link: "/admin/dealer-orders",
    });

    writeAudit(tx, {
      actor,
      action: "dealer_order.created",
      targetType: "dealer_order",
      targetId: id,
      summary: `${dealer.businessName} requested ${num.code} (${input.quantity} × ${itemTitle})`,
      requestId: ctx.requestId,
    });

    return { orderId: id, code: num.code, duplicate: false };
  });
}

export async function quoteDealerOrder(ctx: CommandContext, input: z.output<typeof quoteDealerOrderSchema>) {
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const ref = orders().doc(input.orderId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Dealer order");
    const order = snap.data() as DealerOrderDoc;
    if (!["REQUESTED", "QUOTED"].includes(order.status)) {
      throw new AppError("INVALID_TRANSITION", `Cannot send a quotation when order status is ${order.status}.`);
    }

    const dealerSnap = await tx.get(dealers().doc(order.dealerId));
    const dealerUid = (dealerSnap.data() as DealerProfile | undefined)?.uid ?? null;
    const quotedTotalPaise = input.quotedUnitPricePaise * order.quantity;

    tx.update(ref, {
      quotedUnitPricePaise: input.quotedUnitPricePaise,
      quotedTotalPaise,
      quoteNotes: input.quoteNotes?.trim() || null,
      status: "QUOTED" satisfies DealerOrderStatus,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    });

    if (dealerUid) {
      notifyInApp(tx, {
        recipientUid: dealerUid,
        title: `Quotation ready for ${order.code}`,
        body: `${order.quantity} × ${order.itemTitle} quoted at ₹${(quotedTotalPaise / 100).toLocaleString("en-IN")}. Review and approve in Orders.`,
        link: "/dealer/orders",
      });
    }

    writeAudit(tx, {
      actor,
      action: "dealer_order.quoted",
      targetType: "dealer_order",
      targetId: order.id,
      summary: `Quoted ${order.code} at ₹${(quotedTotalPaise / 100).toFixed(2)}`,
      requestId: ctx.requestId,
    });

    return { orderId: order.id, code: order.code, quotedTotalPaise };
  });
}

export async function respondDealerOrder(ctx: CommandContext, input: z.output<typeof respondDealerOrderSchema>) {
  const caller = ctx.caller!;
  if (caller.role !== "dealer" || !caller.dealerId) throw forbidden("Only the owning dealer can respond to this order.");
  const actor = actorOf(ctx);

  return db().runTransaction(async (tx) => {
    const ref = orders().doc(input.orderId);
    const [snap, dealerSnap] = await Promise.all([tx.get(ref), tx.get(dealers().doc(caller.dealerId!))]);
    if (!dealerSnap.exists || (dealerSnap.data() as DealerProfile).status !== "active") {
      throw forbidden("Your dealer account is not active.");
    }
    if (!hasDealerPermission(dealerSnap.data() as DealerProfile, "dealer.orders.create")) {
      throw forbidden("Your dealer account does not have permission to manage orders.");
    }
    if (!snap.exists) throw notFound("Dealer order");
    const order = snap.data() as DealerOrderDoc;
    if (order.dealerId !== caller.dealerId) throw forbidden();

    let nextStatus: DealerOrderStatus;
    if (input.decision === "approve") {
      if (order.status !== "QUOTED") throw new AppError("INVALID_TRANSITION", "Only quoted orders can be approved.");
      nextStatus = "APPROVED";
    } else if (input.decision === "reject") {
      if (order.status !== "QUOTED") throw new AppError("INVALID_TRANSITION", "Only quoted orders can be rejected.");
      nextStatus = "REJECTED";
    } else {
      if (!["REQUESTED", "QUOTED"].includes(order.status)) {
        throw new AppError("INVALID_TRANSITION", "Only pending or quoted orders can be cancelled.");
      }
      nextStatus = "CANCELLED";
    }

    tx.update(ref, {
      status: nextStatus,
      statusNote: input.note?.trim() || order.statusNote,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    });

    notifyInApp(tx, {
      recipientRole: "admin",
      title: `Dealer ${input.decision}d order ${order.code}`,
      body: `${order.dealerName} marked ${order.code} (${order.itemTitle}) as ${nextStatus}.`,
      link: "/admin/dealer-orders",
    });

    writeAudit(tx, {
      actor,
      action: `dealer_order.${input.decision}`,
      targetType: "dealer_order",
      targetId: order.id,
      summary: `${order.dealerName} set ${order.code} to ${nextStatus}`,
      requestId: ctx.requestId,
    });

    return { orderId: order.id, status: nextStatus };
  });
}

export async function updateDealerOrderStatus(ctx: CommandContext, input: z.output<typeof updateDealerOrderStatusSchema>) {
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const ref = orders().doc(input.orderId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Dealer order");
    const order = snap.data() as DealerOrderDoc;

    const dealerSnap = await tx.get(dealers().doc(order.dealerId));
    const dealerUid = (dealerSnap.data() as DealerProfile | undefined)?.uid ?? null;

    tx.update(ref, {
      status: input.status,
      ...(input.paymentStatus ? { paymentStatus: input.paymentStatus } : {}),
      ...(input.invoiceRef !== undefined ? { invoiceRef: input.invoiceRef?.trim() || null } : {}),
      ...(input.statusNote !== undefined ? { statusNote: input.statusNote?.trim() || null } : {}),
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    });

    if (dealerUid) {
      notifyInApp(tx, {
        recipientUid: dealerUid,
        title: `Order ${order.code} updated: ${input.status}`,
        body: input.statusNote?.trim() || `${order.itemTitle} is now ${input.status}.`,
        link: "/dealer/orders",
      });
    }

    writeAudit(tx, {
      actor,
      action: "dealer_order.status_updated",
      targetType: "dealer_order",
      targetId: order.id,
      summary: `Updated ${order.code} to ${input.status}`,
      requestId: ctx.requestId,
    });

    return { orderId: order.id, status: input.status };
  });
}
