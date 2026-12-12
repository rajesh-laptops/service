import { COLLECTIONS } from "@lsc/constants";
import type { createExpenseSchema, deleteExpenseSchema, z } from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { deterministicId } from "../crypto";
import { notFound } from "../errors";
import { db } from "../firebase";
import { expenseMoneyEntry, MONEY_TRANSACTIONS, postMoney } from "./money";

const expenses = () => db().collection(COLLECTIONS.expenses);

export async function createExpense(ctx: CommandContext, input: z.output<typeof createExpenseSchema>) {
  const actor = actorOf(ctx);
  const id = deterministicId("expense", actor.uid, input.clientRequestId);
  return db().runTransaction(async (tx) => {
    const ref = expenses().doc(id);
    const existing = await tx.get(ref);
    if (existing.exists) return { expenseId: id, duplicate: true };
    tx.create(ref, {
      id,
      date: input.date,
      category: input.category,
      title: input.title,
      amountPaise: input.amountPaise,
      method: input.method,
      vendor: input.vendor ?? null,
      notes: input.notes ?? null,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    });
    postMoney(tx, expenseMoneyEntry({ id, date: input.date, category: input.category, title: input.title, amountPaise: input.amountPaise, method: input.method, vendor: input.vendor ?? null, atMs: Date.now() }, actor));
    writeAudit(tx, {
      action: "expense.create",
      actor,
      targetType: "expense",
      targetId: id,
      summary: `Recorded ₹${(input.amountPaise / 100).toFixed(2)} (${input.category}: ${input.title})`,
      requestId: ctx.requestId,
    });
    return { expenseId: id, duplicate: false };
  });
}

/**
 * "Remove" an expense: it is voided, not deleted — kept for history with who removed it and why,
 * and no longer counted in totals. Its money record is voided in the same transaction.
 */
export async function deleteExpense(ctx: CommandContext, input: z.output<typeof deleteExpenseSchema>) {
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const ref = expenses().doc(input.expenseId);
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("voided")) throw notFound("Expense");
    const moneyRef = db().collection(MONEY_TRANSACTIONS).doc(`exp_${input.expenseId}`);
    const money = await tx.get(moneyRef);
    const title = (snap.get("title") as string | undefined) ?? input.expenseId;
    tx.update(ref, { voided: true, voidReason: input.reason, voidedAt: FieldValue.serverTimestamp(), voidedBy: actor.uid, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid });
    if (money.exists) tx.update(moneyRef, { voided: true, voidReason: input.reason, voidedBy: actor });
    writeAudit(tx, {
      action: "expense.delete",
      actor,
      targetType: "expense",
      targetId: input.expenseId,
      summary: `Removed expense: ${title}`,
      reason: input.reason,
      requestId: ctx.requestId,
    });
    return { expenseId: input.expenseId };
  });
}
