import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { merchantRules, transactions } from "@/db/schema";
import { seedDefaults } from "@/db/seed";
import { requireOwnerSession } from "@/lib/auth";
import {
  DEFAULT_MERCHANT_RULES,
  isFixedCostCategoryId,
} from "@/lib/finance/default-recurring-rules";
import { findMatchingMerchantRule } from "@/lib/finance/merchant-rules";

export async function POST(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const body = (await request.json().catch(() => ({}))) as {
    applyToExisting?: boolean;
  };
  const applyToExisting = body.applyToExisting !== false;

  try {
    const db = await getDb();
    // Ensure all default categories (Wohnen, Versicherungen, Verträge, Abos, Schuldentilgung, etc.) exist
    await seedDefaults(db);

    const existingRules = await db.select().from(merchantRules);
  const existingPatterns = new Set(
    existingRules.map((r) => r.matchPattern.trim().toLowerCase())
  );

  let insertedRulesCount = 0;
  for (const seed of DEFAULT_MERCHANT_RULES) {
    const pat = seed.matchPattern.trim().toLowerCase();
    if (existingPatterns.has(pat)) continue;

    await db
      .insert(merchantRules)
      .values({
        id: `rule_${crypto.randomUUID()}`,
        matchPattern: pat,
        normalizedMerchant: seed.normalizedMerchant,
        categoryId: seed.categoryId,
        accountId: null,
        isRecurring: seed.isRecurring,
        recurrenceIntervalValue: seed.recurrenceIntervalValue,
        recurrenceIntervalUnit: seed.recurrenceIntervalUnit,
      })
      .onConflictDoNothing();
    existingPatterns.add(pat);
    insertedRulesCount++;
  }

  const allRules = await db.select().from(merchantRules);
  const preferredTypeByPattern = new Map(
    DEFAULT_MERCHANT_RULES.filter((r) => r.preferredType).map((r) => [
      r.matchPattern.trim().toLowerCase(),
      r.preferredType!,
    ])
  );

  let updatedTransactionsCount = 0;
  if (applyToExisting) {
    const allTxs = await db.select().from(transactions);
    for (const tx of allTxs) {
      if (tx.status === "ignored") continue;

      const overrides = new Set(tx.manualOverrideFields ?? []);
      const matched = findMatchingMerchantRule(allRules, tx.merchant, tx.note);

      const updates: Partial<typeof transactions.$inferInsert> = {};
      let changed = false;

      if (matched) {
        if (
          matched.categoryId &&
          !overrides.has("categoryId") &&
          tx.categoryId !== matched.categoryId
        ) {
          updates.categoryId = matched.categoryId;
          changed = true;
        }
        if (
          matched.normalizedMerchant &&
          !overrides.has("merchant") &&
          tx.merchant !== matched.normalizedMerchant
        ) {
          updates.merchant = matched.normalizedMerchant;
          changed = true;
        }
        const preferredType = preferredTypeByPattern.get(
          matched.matchPattern.trim().toLowerCase()
        );
        if (
          preferredType &&
          !overrides.has("type") &&
          tx.type !== preferredType &&
          (tx.type === "expense" || tx.type === "transfer")
        ) {
          updates.type = preferredType;
          changed = true;
        }
        if (!overrides.has("isRecurring")) {
          const nextRec = matched.isRecurring;
          const nextVal = nextRec ? (matched.recurrenceIntervalValue ?? 1) : null;
          const nextUnit = nextRec
            ? (matched.recurrenceIntervalUnit ?? "months")
            : null;
          if (
            tx.isRecurring !== nextRec ||
            tx.recurrenceIntervalValue !== nextVal ||
            tx.recurrenceIntervalUnit !== nextUnit
          ) {
            updates.isRecurring = nextRec;
            updates.recurrenceIntervalValue = nextVal;
            updates.recurrenceIntervalUnit = nextUnit;
            changed = true;
          }
        }
      } else if (
        isFixedCostCategoryId(tx.categoryId) &&
        !tx.isRecurring &&
        !overrides.has("isRecurring")
      ) {
        updates.isRecurring = true;
        updates.recurrenceIntervalValue = 1;
        updates.recurrenceIntervalUnit = "months";
        changed = true;
      }

      if (changed) {
        updates.updatedAt = new Date();
        await db
          .update(transactions)
          .set(updates)
          .where(eq(transactions.id, tx.id));
        updatedTransactionsCount++;
      }
    }
  }

    return NextResponse.json({
      insertedRulesCount,
      updatedTransactionsCount,
      totalRulesCount: allRules.length,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unbekannter Fehler beim Anwenden der Regeln.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
