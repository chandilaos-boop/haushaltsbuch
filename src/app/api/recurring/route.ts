import { NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { accounts, categories, merchantRules, transactions } from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";
import {
  DEFAULT_MERCHANT_RULES,
  FIXED_COST_CATEGORY_IDS,
} from "@/lib/finance/default-recurring-rules";
import { ensureDefaultRulesSynced } from "@/lib/finance/sync-default-rules";
import {
  findMatchingMerchantRule,
  monthlyEquivalentCents,
} from "@/lib/finance/merchant-rules";
import {
  getBerlinMonthKey,
  getBerlinMonthRange,
  getCurrentBerlinMonthKey,
} from "@/lib/finance/timezone";
import { isWealthBuildingType } from "@/lib/finance/transaction-types";

export interface RecurringMonthCellDTO {
  month: number; // 1..12
  status: "booked" | "due" | "none";
  amountCents: number;
}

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
  dueInMonth: boolean;
  dueMonths: number[];
  monthAmountCents: number;
  monthSchedule: RecurringMonthCellDTO[];
  occurrenceCount: number;
  ruleId: string | null;
  matchPattern: string;
  activeUntilMonth: string | null;
  priceChanges: Array<{ effectiveFromMonth: string; amountCents: number }>;
  latestTransactionId: string | null;
}

export interface RecurringCategoryGroupDTO {
  categoryId: string;
  categoryName: string;
  color: string;
  monthlyTotalCents: number;
  yearlyTotalCents: number;
  bookedThisMonthCents: number;
  dueThisMonthCents: number;
  items: RecurringItemDTO[];
}

function computeDueMonths(
  intervalValue: number,
  intervalUnit: "days" | "weeks" | "months" | "years",
  anchorMonth: number | null
): number[] {
  const val = intervalValue > 0 ? intervalValue : 1;
  if (intervalUnit === "days" || intervalUnit === "weeks") {
    return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  }
  if (intervalUnit === "months") {
    if (val === 1) return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    if (!anchorMonth) return [];
    const set = new Set<number>();
    for (let m = 1; m <= 12; m++) {
      if ((((m - anchorMonth) % val) + val) % val === 0) {
        set.add(m);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }
  if (intervalUnit === "years") {
    return anchorMonth ? [anchorMonth] : [];
  }
  return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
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

  const [selectedYear, selectedMonthNum] = month.split("-").map(Number);

  const db = await getDb();
  await ensureDefaultRulesSynced(db);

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
    earliestMonthKey: string | null;
    bookedInMonth: boolean;
    monthAmountCents: number;
    bookedByMonthInYear: Map<number, number>;
    occurrenceCount: number;
    ruleId: string | null;
    matchPattern: string;
    activeUntilMonth: string | null;
    priceChanges: Array<{ effectiveFromMonth: string; amountCents: number }>;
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
    const txMonthKey = getBerlinMonthKey(tx.occurredAt);
    const [txYear, txMonthNum] = txMonthKey.split("-").map(Number);

    const intervalValue =
      matchedRule?.recurrenceIntervalValue ??
      tx.recurrenceIntervalValue ??
      1;
    const intervalUnit = (matchedRule?.recurrenceIntervalUnit ??
      tx.recurrenceIntervalUnit ??
      "months") as "days" | "weeks" | "months" | "years";

    const existing = buckets.get(bucketKey);
    if (!existing) {
      if (
        !matchedRule &&
        intervalUnit === "months" &&
        intervalValue === 1 &&
        monthRange.endUtc.getTime() - tx.occurredAt.getTime() > SIXTY_FIVE_DAYS_MS
      ) {
        continue;
      }

      const bookedByMonthInYear = new Map<number, number>();
      if (txYear === selectedYear) {
        bookedByMonthInYear.set(txMonthNum, tx.amountCents);
      }

      buckets.set(bucketKey, {
        key: bucketKey,
        merchant: displayName,
        categoryId: matchedRule?.categoryId ?? tx.categoryId ?? null,
        accountId:
          matchedRule?.accountId ??
          (tx.accountId && tx.accountId !== "acc_other" ? tx.accountId : null),
        type: tx.type,
        recurrenceIntervalValue: intervalValue,
        recurrenceIntervalUnit: intervalUnit,
        latestAmountCents: tx.amountCents,
        currency: tx.currency,
        latestOccurredAt: tx.occurredAt,
        earliestMonthKey: txMonthKey,
        bookedInMonth: inMonth,
        monthAmountCents: inMonth ? tx.amountCents : 0,
        bookedByMonthInYear,
        occurrenceCount: 1,
        ruleId: matchedRule?.id ?? null,
        matchPattern: matchedRule?.matchPattern ?? displayName.toLowerCase(),
        activeUntilMonth: matchedRule?.activeUntilMonth ?? null,
        priceChanges: matchedRule?.priceChanges ?? [],
        latestTransactionId: tx.id,
      });
    } else {
      existing.occurrenceCount += 1;
      if (!existing.earliestMonthKey || txMonthKey < existing.earliestMonthKey) {
        existing.earliestMonthKey = txMonthKey;
      }
      if (inMonth) {
        existing.bookedInMonth = true;
        existing.monthAmountCents += tx.amountCents;
      }
      if (txYear === selectedYear) {
        existing.bookedByMonthInYear.set(
          txMonthNum,
          (existing.bookedByMonthInYear.get(txMonthNum) ?? 0) + tx.amountCents
        );
      }
      if (!existing.ruleId && matchedRule?.id) {
        existing.ruleId = matchedRule.id;
        existing.matchPattern = matchedRule.matchPattern;
        existing.activeUntilMonth = matchedRule.activeUntilMonth ?? null;
        existing.priceChanges = matchedRule.priceChanges ?? [];
      }
    }
  }

  const defaultAmountByPattern = new Map(
    DEFAULT_MERCHANT_RULES.filter((r) => r.defaultAmountCents).map((r) => [
      r.matchPattern.trim().toLowerCase(),
      r.defaultAmountCents!,
    ])
  );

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

    const fallbackAmountCents =
      defaultAmountByPattern.get(rule.matchPattern.trim().toLowerCase()) ?? 0;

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
      latestAmountCents: fallbackAmountCents,
      currency: "EUR",
      latestOccurredAt: null,
      earliestMonthKey: null,
      bookedInMonth: false,
      monthAmountCents: 0,
      bookedByMonthInYear: new Map(),
      occurrenceCount: 0,
      ruleId: rule.id,
      matchPattern: rule.matchPattern,
      activeUntilMonth: rule.activeUntilMonth ?? null,
      priceChanges: rule.priceChanges ?? [],
      latestTransactionId: null,
    });
  }

  const fixedGroupMap = new Map<string, RecurringCategoryGroupDTO>();
  const wealthGroupMap = new Map<string, RecurringCategoryGroupDTO>();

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
        dueThisMonthCents: 0,
        items: [],
      });
    }
  }

  let fixedMonthlyCents = 0;
  let fixedBookedThisMonthCents = 0;
  let fixedDueThisMonthCents = 0;
  let fixedExpectedRemainingCents = 0;
  let wealthMonthlyCents = 0;
  let wealthBookedThisMonthCents = 0;
  let wealthDueThisMonthCents = 0;

  const fixedMonthTotalsCents = new Array<number>(12).fill(0);
  const wealthMonthTotalsCents = new Array<number>(12).fill(0);

  for (const b of buckets.values()) {
    const resolvePlannedAmountForMonth = (mKey: string): number => {
      let amount = b.latestAmountCents;
      for (const pc of b.priceChanges) {
        if (pc.effectiveFromMonth <= mKey) {
          amount = pc.amountCents;
        }
      }
      return amount;
    };

    const effectiveAmountForSelectedMonth = resolvePlannedAmountForMonth(month);
    const eqMonthly =
      b.currency.toUpperCase() === "EUR"
        ? monthlyEquivalentCents(
            effectiveAmountForSelectedMonth,
            b.recurrenceIntervalValue,
            b.recurrenceIntervalUnit
          )
        : 0;

    const anchorMonth = b.latestOccurredAt
      ? Number(getBerlinMonthKey(b.latestOccurredAt).split("-")[1])
      : null;
    const dueMonths = computeDueMonths(
      b.recurrenceIntervalValue,
      b.recurrenceIntervalUnit,
      anchorMonth
    );
    const dueInMonth = b.bookedInMonth || dueMonths.includes(selectedMonthNum);

    const monthSchedule: RecurringMonthCellDTO[] = [];
    for (let m = 1; m <= 12; m++) {
      const mKey = `${selectedYear}-${String(m).padStart(2, "0")}`;
      const isBeforeStart = Boolean(
        b.earliestMonthKey && mKey < b.earliestMonthKey
      );
      const isAfterEnd = Boolean(b.activeUntilMonth && mKey > b.activeUntilMonth);
      const booked = b.bookedByMonthInYear.get(m) ?? 0;
      if (booked > 0) {
        monthSchedule.push({ month: m, status: "booked", amountCents: booked });
      } else if (!isBeforeStart && !isAfterEnd && dueMonths.includes(m)) {
        monthSchedule.push({
          month: m,
          status: "due",
          amountCents: resolvePlannedAmountForMonth(mKey),
        });
      } else {
        monthSchedule.push({ month: m, status: "none", amountCents: 0 });
      }
    }

    const selectedCellForDue = monthSchedule[selectedMonthNum - 1];
    const effectiveDueInMonth =
      selectedCellForDue.status === "booked" ||
      selectedCellForDue.status === "due";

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
      dueInMonth: effectiveDueInMonth,
      dueMonths,
      monthAmountCents: b.monthAmountCents,
      monthSchedule,
      occurrenceCount: b.occurrenceCount,
      ruleId: b.ruleId,
      matchPattern: b.matchPattern,
      activeUntilMonth: b.activeUntilMonth,
      priceChanges: b.priceChanges,
      latestTransactionId: b.latestTransactionId,
    };

    const cat = b.categoryId ? categoryMap.get(b.categoryId) : undefined;
    const catId = cat?.id ?? "__uncategorized__";
    const catName = cat?.name ?? "Sonstige Fixkosten";
    const catColor = cat?.color ?? "#64748b";

    const isWealth = isWealthBuildingType(b.type);
    const targetMap = isWealth ? wealthGroupMap : fixedGroupMap;

    const selectedCell = monthSchedule[selectedMonthNum - 1];
    const selectedCellAmount =
      b.currency.toUpperCase() === "EUR" ? selectedCell.amountCents : 0;

    const group = targetMap.get(catId) ?? {
      categoryId: catId,
      categoryName: catName,
      color: catColor,
      monthlyTotalCents: 0,
      yearlyTotalCents: 0,
      bookedThisMonthCents: 0,
      dueThisMonthCents: 0,
      items: [],
    };
    group.items.push(item);
    group.monthlyTotalCents += eqMonthly;
    group.yearlyTotalCents += eqMonthly * 12;
    group.bookedThisMonthCents += b.monthAmountCents;
    group.dueThisMonthCents += selectedCellAmount;
    targetMap.set(catId, group);

    if (b.currency.toUpperCase() === "EUR") {
      for (let i = 0; i < 12; i++) {
        if (isWealth) {
          wealthMonthTotalsCents[i] += monthSchedule[i].amountCents;
        } else {
          fixedMonthTotalsCents[i] += monthSchedule[i].amountCents;
        }
      }
    }

    if (isWealth) {
      wealthMonthlyCents += eqMonthly;
      wealthBookedThisMonthCents += b.monthAmountCents;
      wealthDueThisMonthCents += selectedCellAmount;
    } else {
      fixedMonthlyCents += eqMonthly;
      fixedBookedThisMonthCents += b.monthAmountCents;
      fixedDueThisMonthCents += selectedCellAmount;
      if (selectedCell.status === "due") {
        fixedExpectedRemainingCents += selectedCellAmount;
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
    year: selectedYear,
    selectedMonthNum,
    totals: {
      fixedMonthlyCents,
      fixedYearlyCents: fixedMonthlyCents * 12,
      fixedBookedThisMonthCents,
      fixedDueThisMonthCents,
      fixedExpectedRemainingCents,
      fixedItemCount: groups.reduce((acc, g) => acc + g.items.length, 0),
      wealthMonthlyCents,
      wealthYearlyCents: wealthMonthlyCents * 12,
      wealthBookedThisMonthCents,
      wealthDueThisMonthCents,
      wealthItemCount: wealthGroups.reduce((acc, g) => acc + g.items.length, 0),
    },
    fixedMonthTotalsCents,
    wealthMonthTotalsCents,
    groups,
    wealthGroups,
    rulesCount: allRules.length,
    accounts: allAccounts,
    categories: allCategories,
  });
}
