import { COLLECTIONS } from "@lsc/constants";
import type { createExpenseSchema, deleteExpenseSchema, z } from "@lsc/validation";
import { FieldValue } from "firebase-admin/firestore";
import { writeAudit } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { deterministicId } from "../crypto";
import { notFound } from "../errors";
import { db } from "../firebase";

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

export async function deleteExpense(ctx: CommandContext, input: z.output<typeof deleteExpenseSchema>) {
  const actor = actorOf(ctx);
  return db().runTransaction(async (tx) => {
    const ref = expenses().doc(input.expenseId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Expense");
    const title = (snap.get("title") as string | undefined) ?? input.expenseId;
    tx.delete(ref);
    writeAudit(tx, {
      action: "expense.delete",
      actor,
      targetType: "expense",
      targetId: input.expenseId,
      summary: `Deleted expense: ${title}`,
      reason: input.reason,
      requestId: ctx.requestId,
    });
    return { expenseId: input.expenseId };
  });
}
