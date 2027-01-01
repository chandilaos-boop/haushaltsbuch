import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { AppDatabase } from "@/db/client";
import { merchantRules, rawNotifications, transactions } from "@/db/schema";
import { seedDefaults } from "@/db/seed";
import {
  DEFAULT_MERCHANT_RULES,
  DEFAULT_RULES_VERSION,
  OBSOLETE_DEFAULT_RULE_PATTERNS,
} from "./default-recurring-rules";
import { findMatchingMerchantRule } from "./merchant-rules";
import { getBerlinDayOfMonth, getBerlinMonthKey } from "./timezone";

export interface SyncDefaultRulesResult {
  insertedRulesCount: number;
  updatedRulesCount: number;
  updatedTransactionsCount: number;
  deduplicatedExcelRowsCount: number;
  totalRulesCount: number;
}

const globalForRuleSync = globalThis as unknown as {
  __haushaltsbuchRulesSyncedVersion?: number;
  __haushaltsbuchRulesSyncPromise?: Promise<SyncDefaultRulesResult> | null;
};

/**
 * Automatically ensures default rules are in sync once per server instance/version
 * so the user never has to click a manual button after updates.
 */
export async function ensureDefaultRulesSynced(
  db: AppDatabase
): Promise<void> {
  if (globalForRuleSync.__haushaltsbuchRulesSyncedVersion === DEFAULT_RULES_VERSION) {
    return;
  }
  if (!globalForRuleSync.__haushaltsbuchRulesSyncPromise) {
    globalForRuleSync.__haushaltsbuchRulesSyncPromise = syncDefaultMerchantRules(
      db,
      { applyToExisting: true }
    )
      .then((res) => {
        globalForRuleSync.__haushaltsbuchRulesSyncedVersion =
          DEFAULT_RULES_VERSION;
        return res;
      })
      .finally(() => {
        globalForRuleSync.__haushaltsbuchRulesSyncPromise = null;
      });
  }
  await globalForRuleSync.__haushaltsbuchRulesSyncPromise;
}

export async function syncDefaultMerchantRules(
  db: AppDatabase,
  options: { applyToExisting?: boolean } = {}
): Promise<SyncDefaultRulesResult> {
  const applyToExisting = options.applyToExisting !== false;

  // Ensure all default categories exist
  await seedDefaults(db);

  // Remove obsolete default rules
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

      const seedPriceChanges =
        seed.priceChanges && seed.priceChanges.length > 0
          ? [...seed.priceChanges].sort((a, b) =>
              a.effectiveFromMonth.localeCompare(b.effectiveFromMonth)
            )
          : null;

      if (!existing) {
        await db
          .insert(merchantRules)
          .values({
            id: `rule_${crypto.randomUUID()}`,
            matchPattern: pat,
            normalizedMerchant: seed.normalizedMerchant,
            categoryId: seed.categoryId,
            accountId: seed.accountId ?? null,
            isRecurring: seed.isRecurring,
            recurrenceIntervalValue: seed.recurrenceIntervalValue,
            recurrenceIntervalUnit: seed.recurrenceIntervalUnit,
            activeUntilMonth: seed.activeUntilMonth ?? null,
            priceChanges: seedPriceChanges ?? [],
          })
          .onConflictDoNothing();
        insertedRulesCount++;
      } else {
        const seedActiveUntil = seed.activeUntilMonth ?? null;
        const seedAccountId = seed.accountId ?? null;
        const needsPriceChangesUpdate = Boolean(
          seedPriceChanges && (existing.priceChanges?.length ?? 0) === 0
        );
        const needsUpdate =
          existing.normalizedMerchant !== seed.normalizedMerchant ||
          existing.categoryId !== seed.categoryId ||
          (seedAccountId !== null && existing.accountId !== seedAccountId) ||
          existing.isRecurring !== seed.isRecurring ||
          existing.recurrenceIntervalValue !== seed.recurrenceIntervalValue ||
          existing.recurrenceIntervalUnit !== seed.recurrenceIntervalUnit ||
          (seedActiveUntil !== null && existing.activeUntilMonth !== seedActiveUntil) ||
          needsPriceChangesUpdate;

        if (needsUpdate) {
          await db
            .update(merchantRules)
            .set({
              normalizedMerchant: seed.normalizedMerchant,
              categoryId: seed.categoryId,
              ...(seedAccountId !== null ? { accountId: seedAccountId } : {}),
              isRecurring: seed.isRecurring,
              recurrenceIntervalValue: seed.recurrenceIntervalValue,
              recurrenceIntervalUnit: seed.recurrenceIntervalUnit,
              ...(seedActiveUntil !== null
                ? { activeUntilMonth: seedActiveUntil }
                : {}),
              ...(needsPriceChangesUpdate && seedPriceChanges
                ? { priceChanges: seedPriceChanges }
                : {}),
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
  let deduplicatedExcelRowsCount = 0;

  if (applyToExisting) {
    const allTxs = await db.select().from(transactions);
    for (const tx of allTxs) {
      if (tx.status === "ignored") continue;

      const overrides = new Set(tx.manualOverrideFields ?? []);
      const updates: Partial<typeof transactions.$inferInsert> = {};
      let changed = false;

      const merchantLower = tx.merchant.trim().toLowerCase();

      // Special amount-based cases
      if (merchantLower.includes("apple.com/bill") && tx.amountCents === 9899) {
        if (
          !overrides.has("merchant") &&
          tx.merchant !== "Apple Developer Account"
        ) {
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
        merchantLower.includes("apple.com/bill") &&
        tx.amountCents === 699
      ) {
        // 6,99 € via Apple.com/Bill is Todoist (monthly, avoids duplicate with Excel "Todoist 7,00 €")
        if (!overrides.has("merchant") && tx.merchant !== "Todoist") {
          updates.merchant = "Todoist";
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
        merchantLower.includes("apple.com/bill") &&
        tx.amountCents === 1300
      ) {
        // 13,00 € via Apple.com/Bill is GoodNotes (yearly)
        if (!overrides.has("merchant") && tx.merchant !== "GoodNotes") {
          updates.merchant = "GoodNotes";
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
        merchantLower.includes("amazon") &&
        tx.amountCents === 899 &&
        tx.type === "expense"
      ) {
        // 8,99 € from Amazon EU is Amazon Prime (monthly)
        if (!overrides.has("merchant") && tx.merchant !== "Amazon Prime") {
          updates.merchant = "Amazon Prime";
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
        merchantLower.includes("apple.com/bill") &&
        tx.amountCents === 2200
      ) {
        // 22,00 € via Apple.com/Bill is Claude Pro subscription
        if (!overrides.has("merchant") && tx.merchant !== "Claude") {
          updates.merchant = "Claude";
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
        (merchantLower.includes("claude") ||
          merchantLower.includes("anthropic")) &&
        tx.amountCents <= 700
      ) {
        // Extra usage credits (e.g. 5,95 €) are one-time, not monthly subscription
        if (!overrides.has("categoryId") && tx.categoryId !== "cat_technik") {
          updates.categoryId = "cat_technik";
          changed = true;
        }
        if (!overrides.has("isRecurring") && tx.isRecurring) {
          updates.isRecurring = false;
          updates.recurrenceIntervalValue = null;
          updates.recurrenceIntervalUnit = null;
          changed = true;
        }
      } else if (
        merchantLower.includes("hochschulsport") &&
        tx.amountCents >= 1000 &&
        tx.amountCents !== 5000 &&
        !merchantLower.includes("mitgliedschaft")
      ) {
        // Course fees (e.g. 15,00 € dance course) are variable Sport expenses, not fixed membership
        if (
          !overrides.has("merchant") &&
          tx.merchant !== "Hochschulsport Kurs"
        ) {
          updates.merchant = "Hochschulsport Kurs";
          changed = true;
        }
        if (!overrides.has("categoryId") && tx.categoryId !== "cat_sport") {
          updates.categoryId = "cat_sport";
          changed = true;
        }
        if (!overrides.has("isRecurring") && tx.isRecurring) {
          updates.isRecurring = false;
          updates.recurrenceIntervalValue = null;
          updates.recurrenceIntervalUnit = null;
          changed = true;
        }
      } else if (
        merchantLower === "fahrrad" &&
        tx.isRecurring &&
        !overrides.has("isRecurring")
      ) {
        updates.isRecurring = false;
        updates.recurrenceIntervalValue = null;
        updates.recurrenceIntervalUnit = null;
        changed = true;
      } else if (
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
          // Replace placeholder "Sonstiges Konto" with the real bank/PayPal account from the rule
          if (
            matched.accountId &&
            !overrides.has("accountId") &&
            (!tx.accountId || tx.accountId === "acc_other")
          ) {
            updates.accountId = matched.accountId;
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

    // Permanently delete Excel matrix duplicate rows (acc_other on day 1 of a month)
    // when a real bank booking already exists for the same recurring merchant in that month,
    // as well as any previously ignored duplicate rows so they never clutter Buchungen.
    const refreshedTxs = await db.select().from(transactions);

    const realBankMerchantMonths = new Set<string>();
    const realDebtMonths = new Set<string>();
    for (const tx of refreshedTxs) {
      if (tx.status !== "confirmed") continue;
      if (!tx.accountId || tx.accountId === "acc_other") continue;
      const monthKey = getBerlinMonthKey(tx.occurredAt);
      if (tx.isRecurring) {
        realBankMerchantMonths.add(
          `${tx.merchant.trim().toLowerCase()}|${monthKey}`
        );
      }
      if (tx.type === "debt_repayment") {
        realDebtMonths.add(monthKey);
      }
    }

    for (const tx of refreshedTxs) {
      const overrides = new Set(tx.manualOverrideFields ?? []);
      if (overrides.has("status")) continue;

      const isPreviouslyMarkedDup =
        tx.status === "ignored" &&
        tx.accountId === "acc_other" &&
        tx.note.includes("Duplikat (bereits über Bankkonto erfasst)");

      const isExcelDay1 =
        tx.accountId === "acc_other" && getBerlinDayOfMonth(tx.occurredAt) === 1;
      const monthKey = getBerlinMonthKey(tx.occurredAt);
      const merchantKey = `${tx.merchant.trim().toLowerCase()}|${monthKey}`;

      const isDuplicateExcelRecurring =
        isExcelDay1 &&
        tx.isRecurring &&
        realBankMerchantMonths.has(merchantKey);

      const isDuplicateExcelCombinedDebt =
        isExcelDay1 &&
        tx.merchant.trim().toLowerCase() === "schuldentilgung" &&
        realDebtMonths.has(monthKey);

      if (
        isPreviouslyMarkedDup ||
        isDuplicateExcelRecurring ||
        isDuplicateExcelCombinedDebt
      ) {
        await db.delete(transactions).where(eq(transactions.id, tx.id));
        deduplicatedExcelRowsCount++;
      }
    }

    // Replace Excel monthly placeholder rows for yearly Posteo (1,00 €/Mo -> 12,00 € on 2026-05-21 via PayPal)
    // and Hochschulsport Mitgliedschaft (2,50 €/Mo -> 50,00 € on 2026-03-03).
    const postCleanTxs = await db.select().from(transactions);

    const excelPosteoPlaceholders = postCleanTxs.filter(
      (tx) =>
        tx.accountId === "acc_other" &&
        tx.merchant.trim().toLowerCase() === "posteo" &&
        tx.amountCents === 100
    );
    if (excelPosteoPlaceholders.length > 0) {
      for (const tx of excelPosteoPlaceholders) {
        await db.delete(transactions).where(eq(transactions.id, tx.id));
        deduplicatedExcelRowsCount++;
      }
    }
    const hasPosteoYearly2026 = postCleanTxs.some(
      (tx) =>
        tx.merchant.trim().toLowerCase() === "posteo" &&
        tx.amountCents >= 1000 &&
        getBerlinMonthKey(tx.occurredAt) === "2026-05"
    );
    if (!hasPosteoYearly2026) {
      await db.insert(transactions).values({
        id: `tx_${crypto.randomUUID()}`,
        occurredAt: new Date("2026-05-21T10:00:00.000Z"),
        amountCents: 1200,
        currency: "EUR",
        type: "expense",
        merchant: "Posteo",
        note: "Jahresabrechnung Posteo (PayPal)",
        categoryId: "cat_abos",
        accountId: "acc_paypal",
        status: "confirmed",
        isManual: false,
        manualOverrideFields: [],
        isRecurring: true,
        recurrenceIntervalValue: 1,
        recurrenceIntervalUnit: "years",
        isDemo: false,
      });
    }

    // Delete ALL Excel (acc_other) Hochschulsport rows (2,50 €, 32,50 €, 52,50 €) and keep
    // only the single yearly 50,00 € membership on 2026-03-03.
    const excelHochschulsportPlaceholders = postCleanTxs.filter(
      (tx) =>
        tx.accountId === "acc_other" &&
        tx.merchant.trim().toLowerCase().includes("hochschulsport")
    );
    if (excelHochschulsportPlaceholders.length > 0) {
      for (const tx of excelHochschulsportPlaceholders) {
        await db.delete(transactions).where(eq(transactions.id, tx.id));
        deduplicatedExcelRowsCount++;
      }
    }
    const hasHochschulsportYearly2026 = postCleanTxs.some(
      (tx) =>
        tx.accountId !== "acc_other" &&
        tx.merchant.trim().toLowerCase().includes("hochschulsport") &&
        tx.amountCents === 5000 &&
        getBerlinMonthKey(tx.occurredAt) === "2026-03"
    );
    if (!hasHochschulsportYearly2026) {
      await db.insert(transactions).values({
        id: `tx_${crypto.randomUUID()}`,
        occurredAt: new Date("2026-03-03T10:00:00.000Z"),
        amountCents: 5000,
        currency: "EUR",
        type: "expense",
        merchant: "Hochschulsport Mitgliedschaft",
        note: "Jahresbeitrag Hochschulsport Uni Kassel",
        categoryId: "cat_sport",
        accountId: "acc_n26",
        status: "confirmed",
        isManual: false,
        manualOverrideFields: [],
        isRecurring: true,
        recurrenceIntervalValue: 1,
        recurrenceIntervalUnit: "years",
        isDemo: false,
      });
    }

    // Ensure fit+fun, Hochschulsport Mitgliedschaft (50 €), and DartsOn are properly set
    for (const tx of postCleanTxs) {
      if (
        tx.merchant.trim().toLowerCase() === "fit+fun" &&
        (!tx.isRecurring || tx.categoryId !== "cat_vertraege")
      ) {
        await db
          .update(transactions)
          .set({
            isRecurring: true,
            recurrenceIntervalValue: 1,
            recurrenceIntervalUnit: "months",
            categoryId: "cat_vertraege",
            updatedAt: new Date(),
          })
          .where(eq(transactions.id, tx.id));
        updatedTransactionsCount++;
      }
      // Restore 50,00 € Hochschulsport Mitgliedschaft if previously misclassified as Kurs
      if (
        tx.merchant.trim().toLowerCase().includes("hochschulsport") &&
        tx.amountCents === 5000 &&
        (!tx.isRecurring ||
          tx.merchant !== "Hochschulsport Mitgliedschaft" ||
          tx.recurrenceIntervalUnit !== "years")
      ) {
        await db
          .update(transactions)
          .set({
            merchant: "Hochschulsport Mitgliedschaft",
            categoryId: "cat_sport",
            isRecurring: true,
            recurrenceIntervalValue: 1,
            recurrenceIntervalUnit: "years",
            updatedAt: new Date(),
          })
          .where(eq(transactions.id, tx.id));
        updatedTransactionsCount++;
      }
      // Normalize Dartapp / Dart-App to DartsOn (yearly, Unterhaltung)
      if (
        /\b(dartapp|dart-app|dart app)\b/i.test(tx.merchant.trim()) &&
        tx.merchant.trim() !== "DartsOn"
      ) {
        await db
          .update(transactions)
          .set({
            merchant: "DartsOn",
            categoryId: "cat_unterhaltung",
            isRecurring: true,
            recurrenceIntervalValue: 1,
            recurrenceIntervalUnit: "years",
            updatedAt: new Date(),
          })
          .where(eq(transactions.id, tx.id));
        updatedTransactionsCount++;
      }
      // Normalize Excel Todoist 7,00 € rows (Oct/Nov 2026) to exact 6,99 €
      if (
        tx.accountId === "acc_other" &&
        tx.merchant.trim().toLowerCase() === "todoist" &&
        tx.amountCents === 700
      ) {
        await db
          .update(transactions)
          .set({ amountCents: 699, updatedAt: new Date() })
          .where(eq(transactions.id, tx.id));
        updatedTransactionsCount++;
      }
      // Own-name transfers (e.g. Trade Republic "Du hast 500,00 € von Jan-Hendrik Pfleging erhalten")
      const txOverrides = new Set(tx.manualOverrideFields ?? []);
      if (
        /\b(jan[-\s]?hendrik\s+pfleging|pfleging,?\s+jan[-\s]?hendrik)\b/i.test(
          tx.merchant
        ) &&
        tx.type !== "transfer" &&
        !txOverrides.has("type")
      ) {
        await db
          .update(transactions)
          .set({
            type: "transfer",
            categoryId: "cat_transfer",
            merchant: "Jan-Hendrik Pfleging",
            updatedAt: new Date(),
          })
          .where(eq(transactions.id, tx.id));
        updatedTransactionsCount++;
      }
    }

    // Auto-clear open needs_review raw notifications that are owner self-transfers
    const openReviews = await db
      .select()
      .from(rawNotifications)
      .where(eq(rawNotifications.parserStatus, "needs_review"));
    for (const raw of openReviews) {
      if (
        /\b(jan[-\s]?hendrik\s+pfleging|pfleging,?\s+jan[-\s]?hendrik)\b/i.test(
          raw.rawText
        )
      ) {
        await db
          .update(rawNotifications)
          .set({
            parserStatus: "ignored",
            parserReason:
              "Eigenüberweisung (Jan-Hendrik Pfleging) automatisch bereinigt",
          })
          .where(
            and(
              eq(rawNotifications.id, raw.id),
              eq(rawNotifications.parserStatus, "needs_review")
            )
          );
      }
    }

    // Backfill 2026 Depot inflows ("zu Depot") & outflows ("aus Depot") from Haushaltsbuch 2026.xlsx
    // so monthly Sparrate & Sparquote match Excel (idempotent: only inserts if month has no such entry).
    const EXCEL_2026_DEPOT_IN: ReadonlyArray<[string, number]> = [
      ["2026-01", 5000],
      ["2026-02", 5735],
      ["2026-03", 5000],
      ["2026-04", 5197],
      ["2026-05", 5634],
      ["2026-06", 6029],
      ["2026-07", 5000],
      ["2026-08", 6298],
      ["2026-09", 5937],
      ["2026-10", 5939],
      ["2026-11", 5761],
    ];
    const EXCEL_2026_DEPOT_OUT: ReadonlyArray<[string, number]> = [
      ["2026-01", 210357],
      ["2026-02", 149998],
      ["2026-04", 55000],
      ["2026-05", 229993],
      ["2026-06", 250000],
      ["2026-07", 350000],
      ["2026-08", 90967],
      ["2026-10", 141086],
    ];

    const existingInvMonths = new Set<string>();
    const existingWithdrawalMonths = new Set<string>();
    for (const tx of postCleanTxs) {
      if (tx.status !== "confirmed") continue;
      const mk = getBerlinMonthKey(tx.occurredAt);
      if (tx.type === "investment") existingInvMonths.add(mk);
      if (tx.type === "investment_withdrawal") existingWithdrawalMonths.add(mk);
    }

    for (const [mk, cents] of EXCEL_2026_DEPOT_IN) {
      if (existingInvMonths.has(mk)) continue;
      await db.insert(transactions).values({
        id: `tx_${crypto.randomUUID()}`,
        occurredAt: new Date(`${mk}-02T11:00:00.000Z`),
        amountCents: cents,
        currency: "EUR",
        type: "investment",
        merchant: "ETF-Sparplan",
        note: "Excel-Jahresimport (zu Depot)",
        categoryId: "cat_investitionen",
        accountId: "acc_trade_republic",
        status: "confirmed",
        isManual: false,
        manualOverrideFields: [],
        isRecurring: true,
        recurrenceIntervalValue: 1,
        recurrenceIntervalUnit: "months",
        isDemo: false,
      });
    }

    for (const [mk, cents] of EXCEL_2026_DEPOT_OUT) {
      if (existingWithdrawalMonths.has(mk)) continue;
      await db.insert(transactions).values({
        id: `tx_${crypto.randomUUID()}`,
        occurredAt: new Date(`${mk}-15T11:00:00.000Z`),
        amountCents: cents,
        currency: "EUR",
        type: "investment_withdrawal",
        merchant: "Depot-Entnahme",
        note: "Excel-Jahresimport (aus Depot)",
        categoryId: "cat_investitionen",
        accountId: "acc_trade_republic",
        status: "confirmed",
        isManual: false,
        manualOverrideFields: [],
        isRecurring: false,
        recurrenceIntervalValue: null,
        recurrenceIntervalUnit: null,
        isDemo: false,
      });
    }
  }

  return {
    insertedRulesCount,
    updatedRulesCount,
    updatedTransactionsCount,
    deduplicatedExcelRowsCount,
    totalRulesCount: allRules.length,
  };
}
