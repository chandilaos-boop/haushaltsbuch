import { getBerlinDayOfMonth, getBerlinMonthRange } from "./timezone";

export interface SummaryTransactionInput {
  id: string;
  occurredAt: Date;
  amountCents: number;
  currency: string;
  type: string; // income | expense | refund | saving | saving_withdrawal | investment | investment_withdrawal | debt_repayment | transfer
  categoryId: string | null;
  status: string; // confirmed | needs_review | pending_card | ignored
  isRecurring?: boolean;
  isDemo?: boolean;
}

export interface SummaryCategoryInput {
  id: string;
  name: string;
  kind: string;
  color: string;
  isBudgetRelevant: boolean;
}

export interface CategoryBreakdownItem {
  categoryId: string | null;
  categoryName: string;
  color: string;
  isBudgetRelevant: boolean;
  netExpenseCents: number;
  transactionCount: number;
}

export interface ForeignCurrencySummary {
  currency: string;
  incomeCents: number;
  netExpenseCents: number;
  transactionCount: number;
}

export interface DailyExpensePoint {
  day: number;
  netExpenseCents: number;
  cumulativeNetExpenseCents: number;
}

export interface MonthlySummary {
  month: string;
  currency: "EUR";
  incomeCents: number;
  grossExpenseCents: number;
  refundCents: number;
  netExpenseCents: number;
  recurringExpenseCents: number;
  oneTimeExpenseCents: number;
  surplusCents: number;
  budgetCents: number | null;
  budgetRelevantNetExpenseCents: number;
  budgetRemainingCents: number | null;
  // Vermögensaufbau (fließt NICHT in Ausgaben/Überschuss/Budget, sondern in Sparrate/Sparquote)
  savingNetCents: number;
  investmentNetCents: number;
  debtRepaymentCents: number;
  wealthBuildingCents: number;
  savingsRatePct: number | null;
  wealthBuildingCount: number;
  transferCount: number;
  pendingCardCount: number;
  needsReviewCount: number;
  hasDemoData: boolean;
  foreignCurrencies: ForeignCurrencySummary[];
  byCategory: CategoryBreakdownItem[];
  dailyExpenses: DailyExpensePoint[];
}

export function computeMonthlySummary(params: {
  month: string;
  transactions: SummaryTransactionInput[];
  categories: SummaryCategoryInput[];
  budgetCents: number | null;
}): MonthlySummary {
  const { month, transactions, categories, budgetCents } = params;
  const { startUtc, endUtc, daysInMonth } = getBerlinMonthRange(month);

  const categoryMap = new Map<string, SummaryCategoryInput>();
  for (const c of categories) {
    categoryMap.set(c.id, c);
  }

  let incomeCents = 0;
  let grossExpenseCents = 0;
  let refundCents = 0;
  let recurringExpenseCents = 0;
  let oneTimeExpenseCents = 0;
  let budgetRelevantNetExpenseCents = 0;
  let savingNetCents = 0;
  let investmentNetCents = 0;
  let debtRepaymentCents = 0;
  let wealthBuildingCount = 0;
  let transferCount = 0;
  let pendingCardCount = 0;
  let needsReviewCount = 0;
  let hasDemoData = false;

  const foreignMap = new Map<string, ForeignCurrencySummary>();
  const categoryTotals = new Map<
    string,
    {
      categoryId: string | null;
      categoryName: string;
      color: string;
      isBudgetRelevant: boolean;
      netExpenseCents: number;
      transactionCount: number;
    }
  >();
  const dailyNet = new Array<number>(daysInMonth).fill(0);

  for (const tx of transactions) {
    if (tx.occurredAt < startUtc || tx.occurredAt >= endUtc) continue;
    if (tx.isDemo) hasDemoData = true;

    if (tx.status === "ignored") continue;
    if (tx.status === "needs_review") {
      needsReviewCount++;
      continue;
    }
    if (tx.status === "pending_card") {
      pendingCardCount++;
      continue;
    }
    if (tx.status !== "confirmed") continue;

    // Exclude internal transfers from all income/expense/budget/wealth sums
    if (tx.type === "transfer") {
      transferCount++;
      continue;
    }

    const currency = tx.currency.toUpperCase();
    if (currency !== "EUR") {
      const entry = foreignMap.get(currency) ?? {
        currency,
        incomeCents: 0,
        netExpenseCents: 0,
        transactionCount: 0,
      };
      if (tx.type === "income") {
        entry.incomeCents += tx.amountCents;
      } else if (tx.type === "expense") {
        entry.netExpenseCents += tx.amountCents;
      } else if (tx.type === "refund") {
        entry.netExpenseCents -= tx.amountCents;
      }
      entry.transactionCount++;
      foreignMap.set(currency, entry);
      continue;
    }

    if (tx.type === "income") {
      incomeCents += tx.amountCents;
      continue;
    }

    // Vermögensaufbau: zählt in Sparrate/Sparquote, NICHT als Ausgabe oder ins Budget
    if (tx.type === "saving") {
      savingNetCents += tx.amountCents;
      wealthBuildingCount++;
      continue;
    }
    if (tx.type === "saving_withdrawal") {
      savingNetCents -= tx.amountCents;
      wealthBuildingCount++;
      continue;
    }
    if (tx.type === "investment") {
      investmentNetCents += tx.amountCents;
      wealthBuildingCount++;
      continue;
    }
    if (tx.type === "investment_withdrawal") {
      investmentNetCents -= tx.amountCents;
      wealthBuildingCount++;
      continue;
    }
    if (tx.type === "debt_repayment") {
      debtRepaymentCents += tx.amountCents;
      wealthBuildingCount++;
      continue;
    }

    const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
    const isBudgetRelevant = cat ? cat.isBudgetRelevant : true;
    const dayIndex = getBerlinDayOfMonth(tx.occurredAt) - 1;

    if (tx.type === "expense" || tx.type === "refund") {
      const delta = tx.type === "expense" ? tx.amountCents : -tx.amountCents;
      if (tx.type === "expense") {
        grossExpenseCents += tx.amountCents;
        if (tx.isRecurring) {
          recurringExpenseCents += tx.amountCents;
        } else {
          oneTimeExpenseCents += tx.amountCents;
        }
      } else {
        refundCents += tx.amountCents;
        if (tx.isRecurring) {
          recurringExpenseCents -= tx.amountCents;
        } else {
          oneTimeExpenseCents -= tx.amountCents;
        }
      }

      if (isBudgetRelevant) {
        budgetRelevantNetExpenseCents += delta;
      }

      if (dayIndex >= 0 && dayIndex < daysInMonth) {
        dailyNet[dayIndex] += delta;
      }

      const key = cat?.id ?? "__uncategorized__";
      const existing = categoryTotals.get(key) ?? {
        categoryId: cat?.id ?? null,
        categoryName: cat?.name ?? "Unkategorisiert",
        color: cat?.color ?? "#64748b",
        isBudgetRelevant,
        netExpenseCents: 0,
        transactionCount: 0,
      };
      existing.netExpenseCents += delta;
      existing.transactionCount += 1;
      categoryTotals.set(key, existing);
    }
  }

  const netExpenseCents = grossExpenseCents - refundCents;
  const surplusCents = incomeCents - netExpenseCents;
  const budgetRemainingCents =
    budgetCents !== null ? budgetCents - budgetRelevantNetExpenseCents : null;
  const wealthBuildingCents =
    savingNetCents + investmentNetCents + debtRepaymentCents;
  const savingsRatePct =
    incomeCents > 0
      ? Math.round((wealthBuildingCents / incomeCents) * 1000) / 10
      : null;

  let cumulative = 0;
  const dailyExpenses: DailyExpensePoint[] = dailyNet.map((val, idx) => {
    cumulative += val;
    return {
      day: idx + 1,
      netExpenseCents: val,
      cumulativeNetExpenseCents: cumulative,
    };
  });

  const byCategory = Array.from(categoryTotals.values()).sort(
    (a, b) => b.netExpenseCents - a.netExpenseCents
  );

  const foreignCurrencies = Array.from(foreignMap.values()).sort((a, b) =>
    a.currency.localeCompare(b.currency)
  );

  return {
    month,
    currency: "EUR",
    incomeCents,
    grossExpenseCents,
    refundCents,
    netExpenseCents,
    recurringExpenseCents,
    oneTimeExpenseCents,
    surplusCents,
    budgetCents,
    budgetRelevantNetExpenseCents,
    budgetRemainingCents,
    savingNetCents,
    investmentNetCents,
    debtRepaymentCents,
    wealthBuildingCents,
    savingsRatePct,
    wealthBuildingCount,
    transferCount,
    pendingCardCount,
    needsReviewCount,
    hasDemoData,
    foreignCurrencies,
    byCategory,
    dailyExpenses,
  };
}
