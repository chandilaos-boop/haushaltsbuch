import { NextResponse } from "next/server";
import { desc, eq, gte, lt, and } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  accounts,
  budgets,
  categories,
  importRuns,
  rawNotifications,
  transactions,
} from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";
import { computeMonthlySummary } from "@/lib/finance/summary";
import {
  getBerlinMonthRange,
  getCurrentBerlinMonthKey,
} from "@/lib/finance/timezone";

export async function GET(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { searchParams } = new URL(request.url);
  const month = searchParams.get("month") || getCurrentBerlinMonthKey();

  let range;
  try {
    range = getBerlinMonthRange(month);
  } catch {
    return NextResponse.json(
      { error: "Ungültiger Monatsparameter (erwartet YYYY-MM)." },
      { status: 400 }
    );
  }

  const db = await getDb();

  const [monthTxs, allCategories, allAccounts, budgetRows, latestRuns, openRawReviews] =
    await Promise.all([
      db
        .select()
        .from(transactions)
        .where(
          and(
            gte(transactions.occurredAt, range.startUtc),
            lt(transactions.occurredAt, range.endUtc)
          )
        )
        .orderBy(desc(transactions.occurredAt)),
      db.select().from(categories).orderBy(categories.sortOrder),
      db.select().from(accounts),
      db.select().from(budgets).where(eq(budgets.month, month)).limit(1),
      db
        .select()
        .from(importRuns)
        .orderBy(desc(importRuns.startedAt))
        .limit(5),
      db
        .select({ id: rawNotifications.id })
        .from(rawNotifications)
        .where(eq(rawNotifications.parserStatus, "needs_review")),
    ]);

  const budgetCents = budgetRows[0]?.amountCents ?? null;
  const summary = computeMonthlySummary({
    month,
    transactions: monthTxs,
    categories: allCategories,
    budgetCents,
  });

  const latestSync = latestRuns[0] ?? null;

  return NextResponse.json({
    summary,
    openRawReviewCount: openRawReviews.length,
    latestSync,
    recentImportRuns: latestRuns,
    categories: allCategories,
    accounts: allAccounts,
  });
}
