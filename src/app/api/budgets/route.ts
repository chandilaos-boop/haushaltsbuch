import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { budgets } from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";

const putBudgetSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  amountCents: z.number().int().positive().nullable(),
});

export async function GET(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { searchParams } = new URL(request.url);
  const month = searchParams.get("month");
  const db = await getDb();

  if (month) {
    const rows = await db
      .select()
      .from(budgets)
      .where(eq(budgets.month, month))
      .limit(1);
    return NextResponse.json({ budget: rows[0] ?? null });
  }

  const all = await db.select().from(budgets);
  return NextResponse.json({ budgets: all });
}

export async function PUT(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const body = await request.json().catch(() => null);
  const parsed = putBudgetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Ungültige Budgetdaten." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const { month, amountCents } = parsed.data;

  if (amountCents === null) {
    await db.delete(budgets).where(eq(budgets.month, month));
    return NextResponse.json({ budget: null });
  }

  const existing = await db
    .select()
    .from(budgets)
    .where(eq(budgets.month, month))
    .limit(1);

  if (existing.length > 0) {
    const [updated] = await db
      .update(budgets)
      .set({ amountCents, updatedAt: new Date() })
      .where(eq(budgets.month, month))
      .returning();
    return NextResponse.json({ budget: updated });
  }

  const [created] = await db
    .insert(budgets)
    .values({
      id: `bud_${crypto.randomUUID()}`,
      month,
      amountCents,
      currency: "EUR",
    })
    .returning();

  return NextResponse.json({ budget: created });
}
