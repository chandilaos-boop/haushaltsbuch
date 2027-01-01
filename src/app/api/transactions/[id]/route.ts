import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { merchantRules, transactions } from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";
import { parseBerlinDateTime } from "@/lib/finance/timezone";
import { TRANSACTION_TYPE_VALUES } from "@/lib/finance/transaction-types";

const updateTxSchema = z.object({
  occurredAt: z.string().min(1).optional(),
  amountCents: z.number().int().positive().optional(),
  currency: z.string().min(3).max(5).optional(),
  type: z.enum(TRANSACTION_TYPE_VALUES).optional(),
  merchant: z.string().min(1).max(120).optional(),
  note: z.string().max(400).optional(),
  categoryId: z.string().nullable().optional(),
  accountId: z.string().nullable().optional(),
  status: z
    .enum(["confirmed", "needs_review", "pending_card", "ignored"])
    .optional(),
  isRecurring: z.boolean().optional(),
  recurrenceIntervalValue: z.number().int().positive().max(365).nullable().optional(),
  recurrenceIntervalUnit: z
    .enum(["days", "weeks", "months", "years"])
    .nullable()
    .optional(),
  saveMerchantRule: z.boolean().optional(),
  applyRuleToExisting: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = updateTxSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Ungültige Änderungsdaten.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const existingRows = await db
    .select()
    .from(transactions)
    .where(eq(transactions.id, id))
    .limit(1);

  if (existingRows.length === 0) {
    return NextResponse.json(
      { error: "Transaktion nicht gefunden." },
      { status: 404 }
    );
  }

  const existing = existingRows[0];
  const overrides = new Set(existing.manualOverrideFields ?? []);
  const updates: Partial<typeof transactions.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (parsed.data.occurredAt !== undefined) {
    const dt = parseBerlinDateTime(parsed.data.occurredAt);
    if (!dt) {
      return NextResponse.json({ error: "Ungültiges Datum." }, { status: 400 });
    }
    updates.occurredAt = dt;
    overrides.add("occurredAt");
  }
  if (parsed.data.amountCents !== undefined) {
    updates.amountCents = parsed.data.amountCents;
    overrides.add("amountCents");
  }
  if (parsed.data.currency !== undefined) {
    updates.currency = parsed.data.currency.toUpperCase();
    overrides.add("currency");
  }
  if (parsed.data.type !== undefined) {
    updates.type = parsed.data.type;
    overrides.add("type");
  }
  if (parsed.data.merchant !== undefined) {
    updates.merchant = parsed.data.merchant.trim();
    overrides.add("merchant");
  }
  if (parsed.data.note !== undefined) {
    updates.note = parsed.data.note.trim();
    overrides.add("note");
  }
  if (parsed.data.categoryId !== undefined) {
    updates.categoryId = parsed.data.categoryId;
    overrides.add("categoryId");
  }
  if (parsed.data.accountId !== undefined) {
    updates.accountId = parsed.data.accountId;
    overrides.add("accountId");
  }
  if (parsed.data.status !== undefined) {
    updates.status = parsed.data.status;
    overrides.add("status");
  }
  if (parsed.data.isRecurring !== undefined) {
    updates.isRecurring = parsed.data.isRecurring;
    overrides.add("isRecurring");
    if (!parsed.data.isRecurring) {
      updates.recurrenceIntervalValue = null;
      updates.recurrenceIntervalUnit = null;
    } else {
      updates.recurrenceIntervalValue =
        parsed.data.recurrenceIntervalValue ?? existing.recurrenceIntervalValue ?? 1;
      updates.recurrenceIntervalUnit =
        parsed.data.recurrenceIntervalUnit ?? existing.recurrenceIntervalUnit ?? "months";
    }
    overrides.add("recurrenceIntervalValue");
    overrides.add("recurrenceIntervalUnit");
  } else {
    if (parsed.data.recurrenceIntervalValue !== undefined) {
      updates.recurrenceIntervalValue = parsed.data.recurrenceIntervalValue;
      overrides.add("recurrenceIntervalValue");
    }
    if (parsed.data.recurrenceIntervalUnit !== undefined) {
      updates.recurrenceIntervalUnit = parsed.data.recurrenceIntervalUnit;
      overrides.add("recurrenceIntervalUnit");
    }
  }

  updates.manualOverrideFields = Array.from(overrides);

  const [updated] = await db
    .update(transactions)
    .set(updates)
    .where(eq(transactions.id, id))
    .returning();

  if (parsed.data.saveMerchantRule && updated.merchant.trim()) {
    const pattern = updated.merchant.trim().toLowerCase();
    await db
      .insert(merchantRules)
      .values({
        id: `rule_${crypto.randomUUID()}`,
        matchPattern: pattern,
        normalizedMerchant: updated.merchant.trim(),
        categoryId: updated.categoryId ?? null,
        accountId: null,
        isRecurring: updated.isRecurring,
        recurrenceIntervalValue: updated.recurrenceIntervalValue,
        recurrenceIntervalUnit: updated.recurrenceIntervalUnit,
      })
      .onConflictDoUpdate({
        target: merchantRules.matchPattern,
        set: {
          normalizedMerchant: updated.merchant.trim(),
          categoryId: updated.categoryId ?? null,
          accountId: null,
          isRecurring: updated.isRecurring,
          recurrenceIntervalValue: updated.recurrenceIntervalValue,
          recurrenceIntervalUnit: updated.recurrenceIntervalUnit,
          updatedAt: new Date(),
        },
      });

    if (parsed.data.applyRuleToExisting !== false) {
      const allTxs = await db.select().from(transactions);
      for (const tx of allTxs) {
        if (tx.id === updated.id) continue;
        const hay = `${tx.merchant} ${tx.note}`.toLowerCase();
        if (hay.includes(pattern)) {
          await db
            .update(transactions)
            .set({
              categoryId: updated.categoryId ?? tx.categoryId,
              isRecurring: updated.isRecurring,
              recurrenceIntervalValue: updated.recurrenceIntervalValue,
              recurrenceIntervalUnit: updated.recurrenceIntervalUnit,
              updatedAt: new Date(),
            })
            .where(eq(transactions.id, tx.id));
        }
      }
    }
  }

  return NextResponse.json({ transaction: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { id } = await context.params;
  const db = await getDb();
  const deleted = await db
    .delete(transactions)
    .where(eq(transactions.id, id))
    .returning();

  if (deleted.length === 0) {
    return NextResponse.json(
      { error: "Transaktion nicht gefunden." },
      { status: 404 }
    );
  }

  return NextResponse.json({ deletedId: id });
}
