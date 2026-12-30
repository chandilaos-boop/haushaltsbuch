import { NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { accounts, categories, merchantRules, transactions } from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";
import { FIXED_COST_CATEGORY_IDS } from "@/lib/finance/default-recurring-rules";
import {
  findMatchingMerchantRule,
  monthlyEquivalentCents,
} from "@/lib/finance/merchant-rules";
import {
  getBerlinMonthRange,
  getCurrentBerlinMonthKey,
} from "@/lib/finance/timezone";
import { isWealthBuildingType } from "@/lib/finance/transaction-types";

export interface RecurringItemDTO {
  key: string;
  merchant: string;
  categoryId: string | null;
  accountId: string | null;
  type: string;
  recurrenceIntervalValue: number;
  recurrenceIntervalUnit: "days" | "weeks" | "months" | "years";
  latestAmountCents: number;
  monthlyEquivalentCents: number;
  currency: string;
  latestOccurredAt: string | null;
  bookedInMonth: boolean;
  monthAmountCents: number;
  occurrenceCount: number;
  ruleId: string | null;
  latestTransactionId: string | null;
}

export interface RecurringCategoryGroupDTO {
  categoryId: string;
  categoryName: string;
  color: string;
  monthlyTotalCents: number;
  yearlyTotalCents: number;
  bookedThisMonthCents: number;
  items: RecurringItemDTO[];
}

export async function GET(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { searchParams } = new URL(request.url);
  const month = searchParams.get("month") || getCurrentBerlinMonthKey();

  let monthRange;
  try {
    monthRange = getBerlinMonthRange(month);
  } catch {
    return NextResponse.json(
      { error: "Ungültiger Monatsparameter (erwartet YYYY-MM)." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const [allCategories, allAccounts, allRules, allTxs] = await Promise.all([
    db.select().from(categories).orderBy(asc(categories.sortOrder)),
    db.select().from(accounts),
    db.select().from(merchantRules).orderBy(asc(merchantRules.matchPattern)),
    db
      .select()
      .from(transactions)
      .where(eq(transactions.status, "confirmed"))
      .orderBy(desc(transactions.occurredAt)),
  ]);

  const categoryMap = new Map(allCategories.map((c) => [c.id, c]));

  // Group recurring transactions (plus any expense in a Fixkosten category) by normalized merchant key.
  interface Bucket {
    key: string;
    merchant: string;
    categoryId: string | null;
    accountId: string | null;
    type: string;
    recurrenceIntervalValue: number;
    recurrenceIntervalUnit: "days" | "weeks" | "months" | "years";
    latestAmountCents: number;
    currency: string;
    latestOccurredAt: Date | null;
    bookedInMonth: boolean;
    monthAmountCents: number;
    occurrenceCount: number;
    ruleId: string | null;
    latestTransactionId: string | null;
  }

  const buckets = new Map<string, Bucket>();

  const SIXTY_FIVE_DAYS_MS = 65 * 24 * 60 * 60 * 1000;

  for (const tx of allTxs) {
    if (tx.type === "transfer" || tx.type === "refund" || tx.type === "income") {
      continue;
    }
    if (!tx.isRecurring) continue;

    const matchedRule = findMatchingMerchantRule(allRules, tx.merchant, tx.note);
    if (matchedRule && !matchedRule.isRecurring) continue;

    const displayName =
      matchedRule?.normalizedMerchant?.trim() || tx.merchant.trim();
    const bucketKey = displayName.toLowerCase();

    const inMonth =
      tx.occurredAt >= monthRange.startUtc && tx.occurredAt < monthRange.endUtc;

    const intervalValue =
      matchedRule?.recurrenceIntervalValue ??
      tx.recurrenceIntervalValue ??
      1;
    const intervalUnit = (matchedRule?.recurrenceIntervalUnit ??
      tx.recurrenceIntervalUnit ??
      "months") as "days" | "weeks" | "months" | "years";

    const existing = buckets.get(bucketKey);
    if (!existing) {
      // allTxs is sorted newest-first, so the first hit is the latest booking.
      // Skip ended monthly items that have no active rule and haven't billed in >65 days.
      if (
        !matchedRule &&
        intervalUnit === "months" &&
        intervalValue === 1 &&
        monthRange.endUtc.getTime() - tx.occurredAt.getTime() > SIXTY_FIVE_DAYS_MS
      ) {
        continue;
      }

      buckets.set(bucketKey, {
        key: bucketKey,
        merchant: displayName,
        categoryId: matchedRule?.categoryId ?? tx.categoryId ?? null,
        accountId: tx.accountId ?? matchedRule?.accountId ?? null,
        type: tx.type,
        recurrenceIntervalValue: intervalValue,
        recurrenceIntervalUnit: intervalUnit,
        latestAmountCents: tx.amountCents,
        currency: tx.currency,
        latestOccurredAt: tx.occurredAt,
        bookedInMonth: inMonth,
        monthAmountCents: inMonth ? tx.amountCents : 0,
        occurrenceCount: 1,
        ruleId: matchedRule?.id ?? null,
        latestTransactionId: tx.id,
      });
    } else {
      existing.occurrenceCount += 1;
      if (inMonth) {
        existing.bookedInMonth = true;
        existing.monthAmountCents += tx.amountCents;
      }
      if (!existing.ruleId && matchedRule?.id) {
        existing.ruleId = matchedRule.id;
      }
    }
  }

  // Also include recurring rules that haven't had a booking yet (so newly configured Abos show up).
  for (const rule of allRules) {
    if (!rule.isRecurring) continue;
    const cat = rule.categoryId ? categoryMap.get(rule.categoryId) : undefined;
    if (cat?.kind === "income" || cat?.kind === "transfer") continue;

    const displayName = rule.normalizedMerchant?.trim() || rule.matchPattern.trim();
    const bucketKey = displayName.toLowerCase();
    if (buckets.has(bucketKey)) continue;

    const type =
      cat?.kind === "debt_repayment"
        ? "debt_repayment"
        : cat?.kind === "investment"
          ? "investment"
          : cat?.kind === "saving"
            ? "saving"
            : "expense";

    buckets.set(bucketKey, {
      key: bucketKey,
      merchant: displayName,
      categoryId: rule.categoryId,
      accountId: rule.accountId,
      type,
      recurrenceIntervalValue: rule.recurrenceIntervalValue ?? 1,
      recurrenceIntervalUnit: (rule.recurrenceIntervalUnit ?? "months") as
        | "days"
        | "weeks"
        | "months"
        | "years",
      latestAmountCents: 0,
      currency: "EUR",
      latestOccurredAt: null,
      bookedInMonth: false,
      monthAmountCents: 0,
      occurrenceCount: 0,
      ruleId: rule.id,
      latestTransactionId: null,
    });
  }

  const fixedGroupMap = new Map<string, RecurringCategoryGroupDTO>();
  const wealthGroupMap = new Map<string, RecurringCategoryGroupDTO>();

  // Pre-seed the 4 core Fixkosten categories in canonical order so the overview always shows them clearly.
  for (const catId of FIXED_COST_CATEGORY_IDS) {
    const cat = categoryMap.get(catId);
    if (cat) {
      fixedGroupMap.set(cat.id, {
        categoryId: cat.id,
        categoryName: cat.name,
        color: cat.color,
        monthlyTotalCents: 0,
        yearlyTotalCents: 0,
        bookedThisMonthCents: 0,
        items: [],
      });
    }
  }

  let fixedMonthlyCents = 0;
  let fixedBookedThisMonthCents = 0;
  let fixedExpectedRemainingCents = 0;
  let wealthMonthlyCents = 0;
  let wealthBookedThisMonthCents = 0;

  for (const b of buckets.values()) {
    const eqMonthly =
      b.currency.toUpperCase() === "EUR"
        ? monthlyEquivalentCents(
            b.latestAmountCents,
            b.recurrenceIntervalValue,
            b.recurrenceIntervalUnit
          )
        : 0;

    const item: RecurringItemDTO = {
      key: b.key,
      merchant: b.merchant,
      categoryId: b.categoryId,
      accountId: b.accountId,
      type: b.type,
      recurrenceIntervalValue: b.recurrenceIntervalValue,
      recurrenceIntervalUnit: b.recurrenceIntervalUnit,
      latestAmountCents: b.latestAmountCents,
      monthlyEquivalentCents: eqMonthly,
      currency: b.currency,
      latestOccurredAt: b.latestOccurredAt
        ? b.latestOccurredAt.toISOString()
        : null,
      bookedInMonth: b.bookedInMonth,
      monthAmountCents: b.monthAmountCents,
      occurrenceCount: b.occurrenceCount,
      ruleId: b.ruleId,
      latestTransactionId: b.latestTransactionId,
    };

    const cat = b.categoryId ? categoryMap.get(b.categoryId) : undefined;
    const catId = cat?.id ?? "__uncategorized__";
    const catName = cat?.name ?? "Sonstige Fixkosten";
    const catColor = cat?.color ?? "#64748b";

    const isWealth = isWealthBuildingType(b.type);
    const targetMap = isWealth ? wealthGroupMap : fixedGroupMap;

    const group = targetMap.get(catId) ?? {
      categoryId: catId,
      categoryName: catName,
      color: catColor,
      monthlyTotalCents: 0,
      yearlyTotalCents: 0,
      bookedThisMonthCents: 0,
      items: [],
    };
    group.items.push(item);
    group.monthlyTotalCents += eqMonthly;
    group.yearlyTotalCents += eqMonthly * 12;
    group.bookedThisMonthCents += b.monthAmountCents;
    targetMap.set(catId, group);

    if (isWealth) {
      wealthMonthlyCents += eqMonthly;
      wealthBookedThisMonthCents += b.monthAmountCents;
    } else {
      fixedMonthlyCents += eqMonthly;
      fixedBookedThisMonthCents += b.monthAmountCents;
      if (!b.bookedInMonth && b.recurrenceIntervalUnit === "months" && b.recurrenceIntervalValue === 1) {
        fixedExpectedRemainingCents += b.latestAmountCents;
      }
    }
  }

  const sortGroupItems = (groups: RecurringCategoryGroupDTO[]) =>
    groups
      .map((g) => ({
        ...g,
        items: g.items.sort(
          (a, b) =>
            b.monthlyEquivalentCents - a.monthlyEquivalentCents ||
            a.merchant.localeCompare(b.merchant, "de")
        ),
      }))
      .sort((a, b) => {
        const oa = categoryMap.get(a.categoryId)?.sortOrder ?? 999;
        const ob = categoryMap.get(b.categoryId)?.sortOrder ?? 999;
        return oa - ob;
      });

  const groups = sortGroupItems(Array.from(fixedGroupMap.values()));
  const wealthGroups = sortGroupItems(Array.from(wealthGroupMap.values()));

  return NextResponse.json({
    month,
    totals: {
      fixedMonthlyCents,
      fixedYearlyCents: fixedMonthlyCents * 12,
      fixedBookedThisMonthCents,
      fixedExpectedRemainingCents,
      fixedItemCount: groups.reduce((acc, g) => acc + g.items.length, 0),
      wealthMonthlyCents,
      wealthYearlyCents: wealthMonthlyCents * 12,
      wealthBookedThisMonthCents,
      wealthItemCount: wealthGroups.reduce((acc, g) => acc + g.items.length, 0),
    },
    groups,
    wealthGroups,
    rulesCount: allRules.length,
    accounts: allAccounts,
    categories: allCategories,
  });
}
