import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { merchantRules, transactions } from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";

const createRuleSchema = z.object({
  matchPattern: z.string().min(1).max(120),
  normalizedMerchant: z.string().max(120).nullable().optional(),
  categoryId: z.string().nullable().optional(),
  accountId: z.string().nullable().optional(),
  isRecurring: z.boolean().optional().default(false),
  recurrenceIntervalValue: z.number().int().positive().max(365).nullable().optional(),
  recurrenceIntervalUnit: z
    .enum(["days", "weeks", "months", "years"])
    .nullable()
    .optional(),
  activeUntilMonth: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .nullable()
    .optional(),
  priceChanges: z
    .array(
      z.object({
        effectiveFromMonth: z.string().regex(/^\d{4}-\d{2}$/),
        amountCents: z.number().int().positive(),
      })
    )
    .optional(),
  applyToExisting: z.boolean().optional().default(false),
});

export async function GET() {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const db = await getDb();
  const rules = await db
    .select()
    .from(merchantRules)
    .orderBy(asc(merchantRules.matchPattern));

  return NextResponse.json({ rules });
}

export async function POST(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const body = await request.json().catch(() => null);
  const parsed = createRuleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Ungültige Händler-Regel.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const pattern = parsed.data.matchPattern.trim();
  const patternLower = pattern.toLowerCase();
  const isRecurring = parsed.data.isRecurring;
  const intervalValue = isRecurring
    ? (parsed.data.recurrenceIntervalValue ?? 1)
    : null;
  const intervalUnit = isRecurring
    ? (parsed.data.recurrenceIntervalUnit ?? "months")
    : null;

  const activeUntilMonth =
    parsed.data.activeUntilMonth === undefined
      ? undefined
      : parsed.data.activeUntilMonth;
  const priceChanges =
    parsed.data.priceChanges === undefined
      ? undefined
      : [...parsed.data.priceChanges].sort((a, b) =>
          a.effectiveFromMonth.localeCompare(b.effectiveFromMonth)
        );

  const existing = await db
    .select()
    .from(merchantRules)
    .where(eq(merchantRules.matchPattern, patternLower))
    .limit(1);

  let savedRule;
  if (existing.length > 0) {
    const [updated] = await db
      .update(merchantRules)
      .set({
        normalizedMerchant: parsed.data.normalizedMerchant?.trim() || null,
        categoryId: parsed.data.categoryId ?? null,
        accountId: parsed.data.accountId ?? null,
        isRecurring,
        recurrenceIntervalValue: intervalValue,
        recurrenceIntervalUnit: intervalUnit,
        ...(activeUntilMonth !== undefined ? { activeUntilMonth } : {}),
        ...(priceChanges !== undefined ? { priceChanges } : {}),
        updatedAt: new Date(),
      })
      .where(eq(merchantRules.id, existing[0].id))
      .returning();
    savedRule = updated;
  } else {
    const [created] = await db
      .insert(merchantRules)
      .values({
        id: `rule_${crypto.randomUUID()}`,
        matchPattern: patternLower,
        normalizedMerchant: parsed.data.normalizedMerchant?.trim() || null,
        categoryId: parsed.data.categoryId ?? null,
        accountId: parsed.data.accountId ?? null,
        isRecurring,
        recurrenceIntervalValue: intervalValue,
        recurrenceIntervalUnit: intervalUnit,
        activeUntilMonth: activeUntilMonth ?? null,
        priceChanges: priceChanges ?? [],
      })
      .returning();
    savedRule = created;
  }

  let updatedTransactionsCount = 0;
  if (parsed.data.applyToExisting) {
    const allTxs = await db.select().from(transactions);
    for (const tx of allTxs) {
      const hay = `${tx.merchant} ${tx.note}`.toLowerCase();
      if (hay.includes(patternLower)) {
        const updates: Partial<typeof transactions.$inferInsert> = {
          updatedAt: new Date(),
        };
        if (savedRule.categoryId) updates.categoryId = savedRule.categoryId;
        if (savedRule.normalizedMerchant) {
          updates.merchant = savedRule.normalizedMerchant;
        }
        updates.isRecurring = savedRule.isRecurring;
        updates.recurrenceIntervalValue = savedRule.recurrenceIntervalValue;
        updates.recurrenceIntervalUnit = savedRule.recurrenceIntervalUnit;

        await db
          .update(transactions)
          .set(updates)
          .where(eq(transactions.id, tx.id));
        updatedTransactionsCount++;
      }
    }
  }

  return NextResponse.json(
    { rule: savedRule, updatedTransactionsCount },
    { status: existing.length > 0 ? 200 : 201 }
  );
}
