import { NextResponse } from "next/server";
import { and, gte, lt } from "drizzle-orm";
import { getDb } from "@/db/client";
import { budgets, categories, transactions } from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";
import {
  getBerlinMonthRange,
  getCurrentBerlinMonthKey,
} from "@/lib/finance/timezone";
import { computeMonthlySummary } from "@/lib/finance/summary";
import { ensureDefaultRulesSynced } from "@/lib/finance/sync-default-rules";

export async function GET(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { searchParams } = new URL(request.url);
  const yearParam = searchParams.get("year");
  const year = yearParam
    ? Number.parseInt(yearParam, 10)
    : Number.parseInt(getCurrentBerlinMonthKey().slice(0, 4), 10);

  if (!Number.isFinite(year) || year < 2000 || year > 2100) {
    return NextResponse.json({ error: "Ungültiges Jahr." }, { status: 400 });
  }

  const { startUtc } = getBerlinMonthRange(`${year}-01`);
  const { endUtc } = getBerlinMonthRange(`${year}-12`);

  const db = await getDb();
  await ensureDefaultRulesSynced(db);
  const [yearTxs, allCategories, allBudgets] = await Promise.all([
    db
      .select()
      .from(transactions)
      .where(
        and(
          gte(transactions.occurredAt, startUtc),
          lt(transactions.occurredAt, endUtc)
        )
      ),
    db.select().from(categories),
    db.select().from(budgets),
  ]);

  const budgetMap = new Map(allBudgets.map((b) => [b.month, b.amountCents]));

  const months = [];
  let totalIncomeCents = 0;
  let totalNetExpenseCents = 0;
  let totalRecurringExpenseCents = 0;
  let totalOneTimeExpenseCents = 0;
  let totalSavingNetCents = 0;
  let totalInvestmentNetCents = 0;
  let totalDebtRepaymentCents = 0;
  let totalWealthBuildingCents = 0;

  for (let m = 1; m <= 12; m++) {
    const monthKey = `${year}-${String(m).padStart(2, "0")}`;
    const summary = computeMonthlySummary({
      month: monthKey,
      transactions: yearTxs,
      categories: allCategories,
      budgetCents: budgetMap.get(monthKey) ?? null,
    });

    totalIncomeCents += summary.incomeCents;
    totalNetExpenseCents += summary.netExpenseCents;
    totalRecurringExpenseCents += summary.recurringExpenseCents;
    totalOneTimeExpenseCents += summary.oneTimeExpenseCents;
    totalSavingNetCents += summary.savingNetCents;
    totalInvestmentNetCents += summary.investmentNetCents;
    totalDebtRepaymentCents += summary.debtRepaymentCents;
    totalWealthBuildingCents += summary.wealthBuildingCents;

    months.push({
      month: monthKey,
      incomeCents: summary.incomeCents,
      netExpenseCents: summary.netExpenseCents,
      recurringExpenseCents: summary.recurringExpenseCents,
      oneTimeExpenseCents: summary.oneTimeExpenseCents,
      surplusCents: summary.surplusCents,
      savingNetCents: summary.savingNetCents,
      investmentNetCents: summary.investmentNetCents,
      debtRepaymentCents: summary.debtRepaymentCents,
      wealthBuildingCents: summary.wealthBuildingCents,
      budgetCents: summary.budgetCents,
      savingsRatePct: summary.savingsRatePct,
    });
  }

  const totalSurplusCents = totalIncomeCents - totalNetExpenseCents;
  const totalSavingsRatePct =
    totalIncomeCents > 0
      ? Math.round((totalWealthBuildingCents / totalIncomeCents) * 1000) / 10
      : null;

  return NextResponse.json({
    year,
    totals: {
      incomeCents: totalIncomeCents,
      netExpenseCents: totalNetExpenseCents,
      recurringExpenseCents: totalRecurringExpenseCents,
      oneTimeExpenseCents: totalOneTimeExpenseCents,
      surplusCents: totalSurplusCents,
      savingNetCents: totalSavingNetCents,
      investmentNetCents: totalInvestmentNetCents,
      debtRepaymentCents: totalDebtRepaymentCents,
      wealthBuildingCents: totalWealthBuildingCents,
      savingsRatePct: totalSavingsRatePct,
    },
    months,
  });
}
