import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { merchantRules, transactions } from "@/db/schema";
import { seedDefaults } from "@/db/seed";
import { requireOwnerSession } from "@/lib/auth";
import {
  DEFAULT_MERCHANT_RULES,
  OBSOLETE_DEFAULT_RULE_PATTERNS,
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
    // Ensure all default categories exist
    await seedDefaults(db);

    // Remove obsolete default rules (e.g. rundfunkbeitrag, generic schuldentilgung, generic apple.com/bill)
    if (OBSOLETE_DEFAULT_RULE_PATTERNS.length > 0) {
      await db
        .delete(merchantRules)
        .where(
          inArray(merchantRules.matchPattern, OBSOLETE_DEFAULT_RULE_PATTERNS)
        );
    }

    const existingRules = await db.select().from(merchantRules);
    const existingByPattern = new Map(
      existingRules.map((r) => [r.matchPattern.trim().toLowerCase(), r])
    );

    let insertedRulesCount = 0;
    let updatedRulesCount = 0;
    for (const seed of DEFAULT_MERCHANT_RULES) {
      const pat = seed.matchPattern.trim().toLowerCase();
      const existing = existingByPattern.get(pat);

      if (!existing) {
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
        insertedRulesCount++;
      } else {
        const needsUpdate =
          existing.normalizedMerchant !== seed.normalizedMerchant ||
          existing.categoryId !== seed.categoryId ||
          existing.isRecurring !== seed.isRecurring ||
          existing.recurrenceIntervalValue !== seed.recurrenceIntervalValue ||
          existing.recurrenceIntervalUnit !== seed.recurrenceIntervalUnit;

        if (needsUpdate) {
          await db
            .update(merchantRules)
            .set({
              normalizedMerchant: seed.normalizedMerchant,
              categoryId: seed.categoryId,
              isRecurring: seed.isRecurring,
              recurrenceIntervalValue: seed.recurrenceIntervalValue,
              recurrenceIntervalUnit: seed.recurrenceIntervalUnit,
              updatedAt: new Date(),
            })
            .where(eq(merchantRules.id, existing.id));
          updatedRulesCount++;
        }
      }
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
        const updates: Partial<typeof transactions.$inferInsert> = {};
        let changed = false;

        const merchantLower = tx.merchant.trim().toLowerCase();

        // Special case: Apple.com/Bill amount-based mapping
        if (
          merchantLower.includes("apple.com/bill") &&
          tx.amountCents === 9899
        ) {
          if (!overrides.has("merchant") && tx.merchant !== "Apple Developer Account") {
            updates.merchant = "Apple Developer Account";
            changed = true;
          }
          if (!overrides.has("categoryId") && tx.categoryId !== "cat_abos") {
            updates.categoryId = "cat_abos";
            changed = true;
          }
          if (
            !overrides.has("isRecurring") &&
            (!tx.isRecurring ||
              tx.recurrenceIntervalValue !== 1 ||
              tx.recurrenceIntervalUnit !== "years")
          ) {
            updates.isRecurring = true;
            updates.recurrenceIntervalValue = 1;
            updates.recurrenceIntervalUnit = "years";
            changed = true;
          }
        } else if (
          merchantLower.includes("apple.com/bill") &&
          tx.amountCents === 999
        ) {
          // 9,99 € on Apple.com/Bill is iCloud+ (avoids duplicate with Excel "iCloud" row)
          if (!overrides.has("merchant") && tx.merchant !== "iCloud") {
            updates.merchant = "iCloud";
            changed = true;
          }
          if (!overrides.has("categoryId") && tx.categoryId !== "cat_abos") {
            updates.categoryId = "cat_abos";
            changed = true;
          }
          if (
            !overrides.has("isRecurring") &&
            (!tx.isRecurring ||
              tx.recurrenceIntervalValue !== 1 ||
              tx.recurrenceIntervalUnit !== "months")
          ) {
            updates.isRecurring = true;
            updates.recurrenceIntervalValue = 1;
            updates.recurrenceIntervalUnit = "months";
            changed = true;
          }
        } else if (
          // Ended bicycle advance from Land Hessen (105,56 €, ended July 2026)
          merchantLower === "fahrrad" &&
          tx.isRecurring &&
          !overrides.has("isRecurring")
        ) {
          updates.isRecurring = false;
          updates.recurrenceIntervalValue = null;
          updates.recurrenceIntervalUnit = null;
          changed = true;
        } else if (
          // Old combined "Schuldentilgung" row from Excel -> keep as non-recurring so KfW & Studierendenwerk stand separately
          merchantLower === "schuldentilgung" &&
          tx.isRecurring &&
          !overrides.has("isRecurring")
        ) {
          updates.isRecurring = false;
          updates.recurrenceIntervalValue = null;
          updates.recurrenceIntervalUnit = null;
          changed = true;
        } else {
          const matched = findMatchingMerchantRule(allRules, tx.merchant, tx.note);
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
          }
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
      updatedRulesCount,
      updatedTransactionsCount,
      totalRulesCount: allRules.length,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unbekannter Fehler beim Anwenden der Regeln.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
