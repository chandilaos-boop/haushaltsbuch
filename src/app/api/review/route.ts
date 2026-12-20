import { NextResponse } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { rawNotifications, transactions } from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";

export async function GET() {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const db = await getDb();

  const [rawReviews, pendingTxs] = await Promise.all([
    db
      .select()
      .from(rawNotifications)
      .where(eq(rawNotifications.parserStatus, "needs_review"))
      .orderBy(desc(rawNotifications.receivedAt)),
    db
      .select()
      .from(transactions)
      .where(inArray(transactions.status, ["needs_review", "pending_card"]))
      .orderBy(desc(transactions.occurredAt)),
  ]);

  return NextResponse.json({
    rawNotifications: rawReviews,
    pendingTransactions: pendingTxs,
  });
}
