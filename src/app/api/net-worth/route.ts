import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { netWorthSnapshots } from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";
import {
  computeNetWorthSeries,
  getMonthEndDateString,
  getNetWorthReminderState,
} from "@/lib/finance/net-worth";
import { HISTORICAL_NET_WORTH_BASELINE } from "@/lib/finance/net-worth-history";

const upsertSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "Ungültiger Monat (YYYY-MM)."),
  recordedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ungültiger Stichtag (YYYY-MM-DD).")
    .optional(),
  depotCents: z.number().int().min(0),
  realEstateSavingsCents: z.number().int().min(0),
  cashN26Cents: z.number().int().min(0).optional().default(0),
  cashComdirectCents: z.number().int().min(0).optional().default(0),
  cashPaypalCents: z.number().int().min(0).optional().default(0),
  cashPhysicalCents: z.number().int().min(0).optional().default(0),
  cashTradeRepublicCents: z.number().int().min(0).optional().default(0),
  cashOtherCents: z.number().int().min(0).optional().default(0),
  debtKfwCents: z.number().int().min(0),
  debtStudierendenwerkCents: z.number().int().min(0),
  debtBafoegCents: z.number().int().min(0).optional().default(0),
  debtOtherCents: z.number().int().min(0).optional().default(0),
  // Weggelassen = vorhandenen Wert behalten, null = nicht erfasst
  depositsCents: z.number().int().nullable().optional(),
  debtRepaymentCents: z.number().int().min(0).nullable().optional(),
  inflationRateBp: z.number().int().min(-10_000).max(10_000).nullable().optional(),
  avgMonthlyExpensesCents: z.number().int().min(0).nullable().optional(),
  note: z.string().max(300).optional().default(""),
});

export async function GET() {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const db = await getDb();
  const rows = await db
    .select()
    .from(netWorthSnapshots)
    .orderBy(asc(netWorthSnapshots.month));

  const series = computeNetWorthSeries(rows, HISTORICAL_NET_WORTH_BASELINE);
  const reminder = getNetWorthReminderState(rows.map((r) => r.month));

  return NextResponse.json({
    snapshots: series,
    reminder,
  });
}

export async function PUT(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const body = await request.json().catch(() => null);
  const parsed = upsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Ungültige Eingaben für die Vermögensbilanz.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const data = parsed.data;
  const recordedAt = data.recordedAt || getMonthEndDateString(data.month);
  const now = new Date();

  const [saved] = await db
    .insert(netWorthSnapshots)
    .values({
      id: `nw_${data.month}`,
      month: data.month,
      recordedAt,
      depotCents: data.depotCents,
      realEstateSavingsCents: data.realEstateSavingsCents,
      cashN26Cents: data.cashN26Cents,
      cashComdirectCents: data.cashComdirectCents,
      cashPaypalCents: data.cashPaypalCents,
      cashPhysicalCents: data.cashPhysicalCents,
      cashTradeRepublicCents: data.cashTradeRepublicCents,
      cashOtherCents: data.cashOtherCents,
      debtKfwCents: data.debtKfwCents,
      debtStudierendenwerkCents: data.debtStudierendenwerkCents,
      debtBafoegCents: data.debtBafoegCents,
      debtOtherCents: data.debtOtherCents,
      depositsCents: data.depositsCents,
      debtRepaymentCents: data.debtRepaymentCents,
      inflationRateBp: data.inflationRateBp,
      avgMonthlyExpensesCents: data.avgMonthlyExpensesCents,
      note: data.note.trim(),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: netWorthSnapshots.month,
      set: {
        recordedAt,
        depotCents: data.depotCents,
        realEstateSavingsCents: data.realEstateSavingsCents,
        cashN26Cents: data.cashN26Cents,
        cashComdirectCents: data.cashComdirectCents,
        cashPaypalCents: data.cashPaypalCents,
        cashPhysicalCents: data.cashPhysicalCents,
        cashTradeRepublicCents: data.cashTradeRepublicCents,
        cashOtherCents: data.cashOtherCents,
        debtKfwCents: data.debtKfwCents,
        debtStudierendenwerkCents: data.debtStudierendenwerkCents,
        debtBafoegCents: data.debtBafoegCents,
        debtOtherCents: data.debtOtherCents,
        depositsCents: data.depositsCents,
        debtRepaymentCents: data.debtRepaymentCents,
        inflationRateBp: data.inflationRateBp,
        avgMonthlyExpensesCents: data.avgMonthlyExpensesCents,
        note: data.note.trim(),
        updatedAt: now,
      },
    })
    .returning();

  return NextResponse.json({ snapshot: saved });
}

export async function DELETE(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { searchParams } = new URL(request.url);
  const month = searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return NextResponse.json(
      { error: "Ungültiger Monatsparameter (YYYY-MM)." },
      { status: 400 }
    );
  }

  const db = await getDb();
  await db
    .delete(netWorthSnapshots)
    .where(eq(netWorthSnapshots.month, month));

  return NextResponse.json({ ok: true });
}
