import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { budgets, transactions } from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";
import {
  berlinWallTimeToUtc,
  getCurrentBerlinMonthKey,
} from "@/lib/finance/timezone";

const demoSchema = z.object({
  action: z.enum(["seed", "clear"]),
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
});

export async function POST(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const body = await request.json().catch(() => null);
  const parsed = demoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Ungültige Aktion." }, { status: 400 });
  }

  const db = await getDb();

  if (parsed.data.action === "clear") {
    const deleted = await db
      .delete(transactions)
      .where(eq(transactions.isDemo, true))
      .returning();
    return NextResponse.json({ clearedCount: deleted.length });
  }

  // Clear previous demo rows first so seeding is idempotent
  await db.delete(transactions).where(eq(transactions.isDemo, true));

  const monthKey = parsed.data.month ?? getCurrentBerlinMonthKey();
  const [yearStr, monthStr] = monthKey.split("-");
  const year = Number.parseInt(yearStr, 10);
  const month = Number.parseInt(monthStr, 10);

  // Matches the briefing acceptance example:
  // 3.000 EUR Einnahmen, 1.200 EUR Nettoausgaben (1.250 EUR Ausgaben - 50 EUR Erstattung),
  // 1.800 EUR Monatsbudget -> 1.800 EUR Überschuss, 600 EUR Puffer
  const demoRows = [
    {
      day: 1,
      hour: 8,
      amountCents: 300000,
      currency: "EUR",
      type: "income",
      merchant: "DEMO: Gehalt",
      note: "Beispieleinnahme (Demo-Daten)",
      categoryId: "cat_gehalt",
      accountId: "acc_comdirect",
      status: "confirmed",
    },
    {
      day: 2,
      hour: 9,
      amountCents: 65000,
      currency: "EUR",
      type: "expense",
      merchant: "DEMO: Warmmiete",
      note: "Monatliche Miete",
      categoryId: "cat_wohnen",
      accountId: "acc_comdirect",
      status: "confirmed",
    },
    {
      day: 4,
      hour: 17,
      amountCents: 18500,
      currency: "EUR",
      type: "expense",
      merchant: "DEMO: REWE Markt",
      note: "Wocheneinkauf",
      categoryId: "cat_lebensmittel",
      accountId: "acc_n26",
      status: "confirmed",
    },
    {
      day: 7,
      hour: 19,
      amountCents: 9500,
      currency: "EUR",
      type: "expense",
      merchant: "DEMO: Trattoria Milano",
      note: "Abendessen",
      categoryId: "cat_restaurant",
      accountId: "acc_n26",
      status: "confirmed",
    },
    {
      day: 10,
      hour: 12,
      amountCents: 12000,
      currency: "EUR",
      type: "expense",
      merchant: "DEMO: DB Bahn",
      note: "Bahnticket (via PayPal)",
      categoryId: "cat_mobilitaet",
      accountId: "acc_paypal",
      status: "confirmed",
    },
    {
      day: 12,
      hour: 15,
      amountCents: 20000,
      currency: "EUR",
      type: "expense",
      merchant: "DEMO: Decathlon Sport",
      note: "Trainingsausrüstung",
      categoryId: "cat_gesundheit",
      accountId: "acc_trade_republic",
      status: "confirmed",
    },
    {
      day: 14,
      hour: 11,
      amountCents: 5000,
      currency: "EUR",
      type: "refund",
      merchant: "DEMO: Decathlon Erstattung",
      note: "Teilerstattung Retoure",
      categoryId: "cat_gesundheit",
      accountId: "acc_trade_republic",
      status: "confirmed",
    },
    {
      day: 15,
      hour: 10,
      amountCents: 50000,
      currency: "EUR",
      type: "transfer",
      merchant: "DEMO: Umbuchung Trade Republic",
      note: "Interner Transfer – zählt nicht als Ausgabe",
      categoryId: "cat_transfer",
      accountId: "acc_comdirect",
      status: "confirmed",
    },
  ];

  for (const row of demoRows) {
    await db.insert(transactions).values({
      id: `tx_demo_${crypto.randomUUID()}`,
      occurredAt: berlinWallTimeToUtc(year, month, row.day, row.hour, 0, 0),
      amountCents: row.amountCents,
      currency: row.currency,
      type: row.type,
      merchant: row.merchant,
      note: row.note,
      categoryId: row.categoryId,
      accountId: row.accountId,
      status: row.status,
      isManual: true,
      manualOverrideFields: [],
      isDemo: true,
    });
  }

  // Set demo budget of 1.800 EUR only if no budget exists for this month yet
  await db
    .insert(budgets)
    .values({
      id: `bud_${crypto.randomUUID()}`,
      month: monthKey,
      amountCents: 180000,
      currency: "EUR",
    })
    .onConflictDoNothing();

  return NextResponse.json({ seededCount: demoRows.length, month: monthKey });
}
