import crypto from "node:crypto";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import type { AppDatabase } from "@/db/client";
import {
  importRuns,
  merchantRules,
  rawNotifications,
  transactions,
  transactionSources,
} from "@/db/schema";
import { parseNotificationsMarkdown, type ExtractedNotificationEntry } from "./markdown-reader";
import { parseNotification } from "@/lib/parser/notification-parser";
import { findMatchingMerchantRule } from "@/lib/finance/merchant-rules";
import { isFixedCostCategoryId } from "@/lib/finance/default-recurring-rules";

export interface IngestResult {
  importRunId: string;
  status: "success" | "partial" | "failed";
  totalEntries: number;
  newEntries: number;
  createdTransactions: number;
  linkedTransactions: number;
  reviewEntries: number;
  ignoredEntries: number;
  errorCount: number;
  errorMessage: string | null;
}

const TWO_MINUTES_MS = 2 * 60 * 1000;
const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export async function ingestEntries(
  db: AppDatabase,
  params: {
    /** "markdown_watcher" steht immer für die vollständige Bankbenachrichtigungen.md. */
    sourceType:
      | "markdown_watcher"
      | "iphone_webhook"
      | "csv_import"
      | "manual_upload";
    entries: ExtractedNotificationEntry[];
    checkpoint?: Record<string, unknown> | null;
  }
): Promise<IngestResult> {
  const importRunId = `imp_${crypto.randomUUID()}`;
  const startedAt = new Date();

  await db.insert(importRuns).values({
    id: importRunId,
    sourceType: params.sourceType,
    status: "running",
    startedAt,
    totalEntries: params.entries.length,
    checkpoint: params.checkpoint ?? null,
  });

  const allMerchantRules = await db.select().from(merchantRules);

  let newEntries = 0;
  let createdTransactions = 0;
  let linkedTransactions = 0;
  let reviewEntries = 0;
  let ignoredEntries = 0;
  let errorCount = 0;
  const errors: string[] = [];

  for (const entry of params.entries) {
    try {
      // Idempotency check by deterministic entryKey
      const existing = await db
        .select({
          id: rawNotifications.id,
          parserStatus: rawNotifications.parserStatus,
        })
        .from(rawNotifications)
        .where(eq(rawNotifications.entryKey, entry.entryKey))
        .limit(1);

      if (existing.length > 0) {
        // A review item first sent by the iPhone is now confirmed to be in the
        // file, so it may be reconciled once that line is corrected or removed.
        if (
          params.sourceType === "markdown_watcher" &&
          existing[0].parserStatus === "needs_review"
        ) {
          await db
            .update(rawNotifications)
            .set({ importRunId })
            .where(eq(rawNotifications.id, existing[0].id));
        }
        continue;
      }

      // Heal entries previously ingested with the GLUED_DATE_APP_RE bug
      // (where ", HH:MM" was misparsed as sourceApp and receivedAt defaulted to 12:00).
      // Updating the existing raw_notification + linked transaction in place prevents
      // duplicates and keeps resolved review items resolved.
      const legacyBrokenMatches = await db
        .select({
          id: rawNotifications.id,
          sourceApp: rawNotifications.sourceApp,
        })
        .from(rawNotifications)
        .where(
          and(
            eq(rawNotifications.rawText, entry.rawText),
            eq(rawNotifications.occurrenceRank, entry.occurrenceRank)
          )
        );

      const legacyBroken = legacyBrokenMatches.find((row) =>
        /^,\s*\d{1,2}:\d{2}/.test(row.sourceApp)
      );

      if (legacyBroken) {
        await db
          .update(rawNotifications)
          .set({
            entryKey: entry.entryKey,
            contentHash: entry.contentHash,
            sourceApp: entry.sourceApp,
            receivedAt: entry.receivedAt,
          })
          .where(eq(rawNotifications.id, legacyBroken.id));

        const linkedSources = await db
          .select({ transactionId: transactionSources.transactionId })
          .from(transactionSources)
          .where(
            and(
              eq(transactionSources.rawNotificationId, legacyBroken.id),
              eq(transactionSources.relation, "primary")
            )
          )
          .limit(1);

        if (linkedSources.length > 0) {
          const [linkedTx] = await db
            .select()
            .from(transactions)
            .where(eq(transactions.id, linkedSources[0].transactionId))
            .limit(1);

          if (linkedTx) {
            const overrides = new Set(linkedTx.manualOverrideFields ?? []);
            // If a real-timestamp twin already exists (e.g. from iPhone webhook),
            // remove the broken 12:00 duplicate instead of keeping two transactions.
            const twinWindowStart = new Date(
              entry.receivedAt.getTime() - TWO_MINUTES_MS
            );
            const twinWindowEnd = new Date(
              entry.receivedAt.getTime() + TWO_MINUTES_MS
            );
            const twinCandidates = await db
              .select()
              .from(transactions)
              .where(
                and(
                  eq(transactions.isDemo, false),
                  eq(transactions.amountCents, linkedTx.amountCents),
                  eq(transactions.currency, linkedTx.currency),
                  eq(transactions.type, linkedTx.type),
                  gte(transactions.occurredAt, twinWindowStart),
                  lte(transactions.occurredAt, twinWindowEnd)
                )
              );

            const realTwin = twinCandidates.find(
              (tx) =>
                tx.id !== linkedTx.id &&
                tx.accountId === linkedTx.accountId &&
                tx.merchant.trim().toLowerCase() ===
                  linkedTx.merchant.trim().toLowerCase()
            );

            if (realTwin && !linkedTx.isManual && overrides.size === 0) {
              await db
                .insert(transactionSources)
                .values({
                  id: `src_${crypto.randomUUID()}`,
                  transactionId: realTwin.id,
                  rawNotificationId: legacyBroken.id,
                  relation: "duplicate_provider",
                })
                .onConflictDoNothing();
              await db
                .delete(transactions)
                .where(eq(transactions.id, linkedTx.id));
            } else if (!overrides.has("occurredAt")) {
              await db
                .update(transactions)
                .set({
                  occurredAt: entry.receivedAt,
                  updatedAt: new Date(),
                })
                .where(eq(transactions.id, linkedTx.id));
            }
          }
        }
        continue;
      }

      newEntries++;
      const parsed = parseNotification({
        sourceApp: entry.sourceApp,
        title: entry.title,
        rawText: entry.rawText,
        parseWarning: entry.parseWarning,
      });

      const rawId = `raw_${crypto.randomUUID()}`;

      await db.insert(rawNotifications).values({
        id: rawId,
        entryKey: entry.entryKey,
        contentHash: entry.contentHash,
        occurrenceRank: entry.occurrenceRank,
        sourceApp: entry.sourceApp,
        receivedAt: entry.receivedAt,
        title: entry.title,
        rawText: entry.rawText,
        importRunId,
        parserStatus: parsed.status,
        parserReason: "reason" in parsed ? (parsed.reason ?? null) : null,
        parsedPayload: parsed as unknown as Record<string, unknown>,
      });

      if (parsed.status === "ignored") {
        ignoredEntries++;
        continue;
      }

      if (parsed.status === "needs_review") {
        reviewEntries++;
        continue;
      }

      // 1. Check PayPal <-> Bank debit deduplication
      if (parsed.isPaypalBankDebit && parsed.type === "expense") {
        const windowStart = new Date(entry.receivedAt.getTime() - FIVE_DAYS_MS);
        const windowEnd = new Date(entry.receivedAt.getTime() + FIVE_DAYS_MS);
        const paypalMatches = await db
          .select()
          .from(transactions)
          .where(
            and(
              eq(transactions.accountId, "acc_paypal"),
              eq(transactions.amountCents, parsed.amountCents),
              eq(transactions.currency, parsed.currency),
              eq(transactions.type, "expense"),
              gte(transactions.occurredAt, windowStart),
              lte(transactions.occurredAt, windowEnd)
            )
          )
          .limit(1);

        if (paypalMatches.length > 0) {
          await db
            .insert(transactionSources)
            .values({
              id: `src_${crypto.randomUUID()}`,
              transactionId: paypalMatches[0].id,
              rawNotificationId: rawId,
              relation: "linked_paypal_debit",
            })
            .onConflictDoNothing();
          linkedTransactions++;
          continue;
        }

        // PayPal transactions are tracked via PayPal notifications; always ignore
        // bank-account debits from PayPal even if no matching PayPal entry exists yet.
        await db
          .update(rawNotifications)
          .set({
            parserStatus: "ignored",
            parserReason:
              "PayPal-Abbuchung auf Bankkonto ignoriert (wird über PayPal erfasst)",
          })
          .where(eq(rawNotifications.id, rawId));
        ignoredEntries++;
        continue;
      }

      // Reverse case: PayPal notification arrives after bank debit mentioning PayPal
      if (parsed.provider === "paypal" && parsed.type === "expense") {
        const windowStart = new Date(entry.receivedAt.getTime() - FIVE_DAYS_MS);
        const windowEnd = new Date(entry.receivedAt.getTime() + FIVE_DAYS_MS);
        const candidates = await db
          .select()
          .from(transactions)
          .where(
            and(
              eq(transactions.amountCents, parsed.amountCents),
              eq(transactions.currency, parsed.currency),
              eq(transactions.type, "expense"),
              gte(transactions.occurredAt, windowStart),
              lte(transactions.occurredAt, windowEnd)
            )
          );

        const bankPaypalMatch = candidates.find(
          (tx) =>
            tx.accountId !== "acc_paypal" &&
            tx.merchant.toLowerCase().includes("paypal")
        );

        if (bankPaypalMatch) {
          // Enrich merchant/category if not manually overridden
          const overrides = new Set(bankPaypalMatch.manualOverrideFields ?? []);
          const updates: Partial<typeof transactions.$inferInsert> = {
            updatedAt: new Date(),
          };
          if (!overrides.has("merchant") && parsed.merchant) {
            updates.merchant = parsed.merchant;
          }
          if (!overrides.has("categoryId") && parsed.categoryId) {
            updates.categoryId = parsed.categoryId;
          }
          await db
            .update(transactions)
            .set(updates)
            .where(eq(transactions.id, bankPaypalMatch.id));

          await db
            .insert(transactionSources)
            .values({
              id: `src_${crypto.randomUUID()}`,
              transactionId: bankPaypalMatch.id,
              rawNotificationId: rawId,
              relation: "linked_paypal_debit",
            })
            .onConflictDoNothing();
          linkedTransactions++;
          continue;
        }
      }

      // 2. Check pending_card -> confirmed settlement upgrade
      if (parsed.txStatus === "confirmed" && parsed.type === "expense") {
        const windowStart = new Date(entry.receivedAt.getTime() - SEVEN_DAYS_MS);
        const windowEnd = new Date(entry.receivedAt.getTime() + SEVEN_DAYS_MS);
        const pendingMatches = await db
          .select()
          .from(transactions)
          .where(
            and(
              eq(transactions.accountId, parsed.accountId),
              eq(transactions.amountCents, parsed.amountCents),
              eq(transactions.currency, parsed.currency),
              eq(transactions.status, "pending_card"),
              gte(transactions.occurredAt, windowStart),
              lte(transactions.occurredAt, windowEnd)
            )
          )
          .limit(1);

        if (pendingMatches.length > 0) {
          const target = pendingMatches[0];
          const overrides = new Set(target.manualOverrideFields ?? []);
          await db
            .update(transactions)
            .set({
              status: overrides.has("status") ? target.status : "confirmed",
              updatedAt: new Date(),
            })
            .where(eq(transactions.id, target.id));

          await db
            .insert(transactionSources)
            .values({
              id: `src_${crypto.randomUUID()}`,
              transactionId: target.id,
              rawNotificationId: rawId,
              relation: "linked_settlement",
            })
            .onConflictDoNothing();
          linkedTransactions++;
          continue;
        }
      }

      // 3. Apply merchant rules database before creating new transaction
      const matchedRule = findMatchingMerchantRule(
        allMerchantRules,
        parsed.merchant,
        entry.rawText
      );
      const finalMerchant =
        matchedRule?.normalizedMerchant?.trim() || parsed.merchant;
      const finalCategoryId = matchedRule?.categoryId ?? parsed.categoryId;
      const finalAccountId = matchedRule?.accountId ?? parsed.accountId;
      const finalType =
        parsed.type === "expense" && finalCategoryId === "cat_schuldentilgung"
          ? "debt_repayment"
          : (parsed.type === "expense" || parsed.type === "transfer") &&
              finalCategoryId === "cat_investitionen"
            ? "investment"
            : parsed.type === "expense" && finalCategoryId === "cat_sparen"
              ? "saving"
              : parsed.type;
      const isRecurring = matchedRule
        ? matchedRule.isRecurring
        : isFixedCostCategoryId(finalCategoryId);
      const recurrenceIntervalValue = isRecurring
        ? (matchedRule?.recurrenceIntervalValue ?? 1)
        : null;
      const recurrenceIntervalUnit = isRecurring
        ? (matchedRule?.recurrenceIntervalUnit ?? "months")
        : null;

      // 4. Semantic duplicate check (e.g., iPhone Shortcut webhook vs Mac Obsidian watcher
      // sending the same notification with minor formatting differences like brackets or NBSP).
      // Comparing against occurrenceRank preserves multiple legitimate identical payments.
      const dupWindowStart = new Date(
        entry.receivedAt.getTime() - TWO_MINUTES_MS
      );
      const dupWindowEnd = new Date(
        entry.receivedAt.getTime() + TWO_MINUTES_MS
      );
      const samePaymentCandidates = await db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.isDemo, false),
            eq(transactions.accountId, finalAccountId),
            eq(transactions.amountCents, parsed.amountCents),
            eq(transactions.currency, parsed.currency),
            eq(transactions.type, finalType),
            gte(transactions.occurredAt, dupWindowStart),
            lte(transactions.occurredAt, dupWindowEnd)
          )
        );

      const normalizedFinalMerchant = finalMerchant.trim().toLowerCase();
      const matchingExistingTxs = samePaymentCandidates.filter(
        (tx) => tx.merchant.trim().toLowerCase() === normalizedFinalMerchant
      );

      if (matchingExistingTxs.length >= entry.occurrenceRank) {
        const targetTx =
          matchingExistingTxs[entry.occurrenceRank - 1] ??
          matchingExistingTxs[0];
        await db
          .insert(transactionSources)
          .values({
            id: `src_${crypto.randomUUID()}`,
            transactionId: targetTx.id,
            rawNotificationId: rawId,
            relation: "duplicate_provider",
          })
          .onConflictDoNothing();
        linkedTransactions++;
        continue;
      }

      const txId = `tx_${crypto.randomUUID()}`;
      await db.insert(transactions).values({
        id: txId,
        occurredAt: entry.receivedAt,
        amountCents: parsed.amountCents,
        currency: parsed.currency,
        type: finalType,
        merchant: finalMerchant,
        note: "",
        categoryId: finalCategoryId,
        accountId: finalAccountId,
        status: parsed.txStatus,
        isManual: false,
        manualOverrideFields: [],
        isRecurring,
        recurrenceIntervalValue,
        recurrenceIntervalUnit,
        isDemo: false,
      });

      await db.insert(transactionSources).values({
        id: `src_${crypto.randomUUID()}`,
        transactionId: txId,
        rawNotificationId: rawId,
        relation: "primary",
      });

      createdTransactions++;
    } catch (err) {
      errorCount++;
      errors.push(
        err instanceof Error ? err.message : "Unbekannter Importfehler"
      );
    }
  }

  // Reconcile stale needs_review entries from earlier markdown_watcher runs
  // whose lines were corrected or removed in Bankbenachrichtigungen.md.
  // Only a full-file import may do this: single iPhone messages say nothing
  // about the other open review items.
  if (params.sourceType === "markdown_watcher" && params.entries.length > 0) {
    const currentEntryKeys = new Set(params.entries.map((e) => e.entryKey));
    const openMarkdownReviews = await db
      .select({
        id: rawNotifications.id,
        entryKey: rawNotifications.entryKey,
      })
      .from(rawNotifications)
      .innerJoin(importRuns, eq(rawNotifications.importRunId, importRuns.id))
      .where(
        and(
          eq(rawNotifications.parserStatus, "needs_review"),
          eq(importRuns.sourceType, "markdown_watcher")
        )
      );

    const staleIds = openMarkdownReviews
      .filter((row) => !currentEntryKeys.has(row.entryKey))
      .map((row) => row.id);

    if (staleIds.length > 0) {
      await db
        .update(rawNotifications)
        .set({
          parserStatus: "ignored",
          parserReason:
            "Veraltet: Eintrag wurde in Bankbenachrichtigungen.md korrigiert oder entfernt",
        })
        .where(inArray(rawNotifications.id, staleIds));
    }
  }

  const status: "success" | "partial" | "failed" =
    errorCount === 0
      ? "success"
      : errorCount < params.entries.length
        ? "partial"
        : "failed";
  const errorMessage = errors.length > 0 ? errors.slice(0, 5).join("; ") : null;

  await db
    .update(importRuns)
    .set({
      status,
      finishedAt: new Date(),
      newEntries,
      createdTransactions,
      reviewEntries,
      ignoredEntries,
      errorCount,
      errorMessage,
    })
    .where(eq(importRuns.id, importRunId));

  return {
    importRunId,
    status,
    totalEntries: params.entries.length,
    newEntries,
    createdTransactions,
    linkedTransactions,
    reviewEntries,
    ignoredEntries,
    errorCount,
    errorMessage,
  };
}

export async function ingestMarkdownContent(
  db: AppDatabase,
  params: {
    content: string;
    sourceType?: "markdown_watcher" | "iphone_webhook" | "manual_upload";
    checkpoint?: Record<string, unknown> | null;
  }
): Promise<IngestResult> {
  const parsed = parseNotificationsMarkdown(params.content);
  return ingestEntries(db, {
    sourceType: params.sourceType ?? "iphone_webhook",
    entries: parsed.entries,
    checkpoint: {
      ...(params.checkpoint ?? {}),
      fileHash: parsed.fileHash,
      totalLines: parsed.totalLines,
    },
  });
}
