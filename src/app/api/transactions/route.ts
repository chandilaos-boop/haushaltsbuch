import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, eq, gte, lt, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import {
  merchantRules,
  transactionReceipts,
  transactions,
  transactionSources,
} from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";
import { ensureDefaultRulesSynced } from "@/lib/finance/sync-default-rules";
import {
  getBerlinMonthRange,
  parseBerlinDateTime,
} from "@/lib/finance/timezone";
import { TRANSACTION_TYPE_VALUES } from "@/lib/finance/transaction-types";

const createTxSchema = z.object({
  occurredAt: z.string().min(1),
  amountCents: z.number().int().positive(),
  currency: z.string().min(3).max(5).default("EUR"),
  type: z.enum(TRANSACTION_TYPE_VALUES),
  merchant: z.string().min(1).max(120),
  note: z.string().max(400).optional().default(""),
  categoryId: z.string().nullable().optional(),
  accountId: z.string().nullable().optional(),
  status: z
    .enum(["confirmed", "needs_review", "pending_card", "ignored"])
    .optional()
    .default("confirmed"),
  isRecurring: z.boolean().optional().default(false),
  recurrenceIntervalValue: z.number().int().positive().max(365).nullable().optional(),
  recurrenceIntervalUnit: z
    .enum(["days", "weeks", "months", "years"])
    .nullable()
    .optional(),
  saveMerchantRule: z.boolean().optional().default(false),
});

export async function GET(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { searchParams } = new URL(request.url);
  const month = searchParams.get("month");
  const q = searchParams.get("q")?.trim().toLowerCase() || "";
  const type = searchParams.get("type") || "";
  const categoryId = searchParams.get("categoryId") || "";
  const accountId = searchParams.get("accountId") || "";
  const status = searchParams.get("status") || "";

  const conditions = [];
  if (month) {
    try {
      const range = getBerlinMonthRange(month);
      conditions.push(gte(transactions.occurredAt, range.startUtc));
      conditions.push(lt(transactions.occurredAt, range.endUtc));
    } catch {
      return NextResponse.json(
        { error: "Ungültiger Monatsparameter." },
        { status: 400 }
      );
    }
  }
  if (type) conditions.push(eq(transactions.type, type));
  if (categoryId) conditions.push(eq(transactions.categoryId, categoryId));
  if (accountId) conditions.push(eq(transactions.accountId, accountId));
  if (status) {
    conditions.push(eq(transactions.status, status));
  } else {
    conditions.push(ne(transactions.status, "ignored"));
  }

  const db = await getDb();
  await ensureDefaultRulesSynced(db);
  const rows = await db
    .select()
    .from(transactions)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(transactions.occurredAt));

  const filtered = q
    ? rows.filter(
        (tx) =>
          tx.merchant.toLowerCase().includes(q) ||
          tx.note.toLowerCase().includes(q)
      )
    : rows;

  const [sources, receipts] = await Promise.all([
    db.select().from(transactionSources),
    db
      .select({ transactionId: transactionReceipts.transactionId })
      .from(transactionReceipts),
  ]);
  const sourceCountMap = new Map<string, number>();
  for (const s of sources) {
    sourceCountMap.set(
      s.transactionId,
      (sourceCountMap.get(s.transactionId) ?? 0) + 1
    );
  }
  const receiptCountMap = new Map<string, number>();
  for (const r of receipts) {
    receiptCountMap.set(
      r.transactionId,
      (receiptCountMap.get(r.transactionId) ?? 0) + 1
    );
  }

  return NextResponse.json({
    transactions: filtered.map((tx) => ({
      ...tx,
      sourceCount: sourceCountMap.get(tx.id) ?? 0,
      receiptCount: receiptCountMap.get(tx.id) ?? 0,
    })),
  });
}

export async function POST(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const body = await request.json().catch(() => null);
  const parsed = createTxSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Ungültige Transaktionsdaten.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const occurredAt = parseBerlinDateTime(parsed.data.occurredAt);
  if (!occurredAt) {
    return NextResponse.json(
      { error: "Ungültiges Datum." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const id = `tx_${crypto.randomUUID()}`;
  const now = new Date();

  const isRecurring = parsed.data.isRecurring;
  const intervalValue = isRecurring
    ? (parsed.data.recurrenceIntervalValue ?? 1)
    : null;
  const intervalUnit = isRecurring
    ? (parsed.data.recurrenceIntervalUnit ?? "months")
    : null;

  const [created] = await db
    .insert(transactions)
    .values({
      id,
      occurredAt,
      amountCents: parsed.data.amountCents,
      currency: parsed.data.currency.toUpperCase(),
      type: parsed.data.type,
      merchant: parsed.data.merchant.trim(),
      note: parsed.data.note.trim(),
      categoryId: parsed.data.categoryId ?? null,
      accountId: parsed.data.accountId ?? "acc_cash",
      status: parsed.data.status,
      isManual: true,
      manualOverrideFields: [
        "occurredAt",
        "amountCents",
        "currency",
        "type",
        "merchant",
        "note",
        "categoryId",
        "accountId",
        "status",
        "isRecurring",
        "recurrenceIntervalValue",
        "recurrenceIntervalUnit",
      ],
      isRecurring,
      recurrenceIntervalValue: intervalValue,
      recurrenceIntervalUnit: intervalUnit,
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  if (parsed.data.saveMerchantRule && parsed.data.merchant.trim()) {
    const pattern = parsed.data.merchant.trim().toLowerCase();
    await db
      .insert(merchantRules)
      .values({
        id: `rule_${crypto.randomUUID()}`,
        matchPattern: pattern,
        normalizedMerchant: parsed.data.merchant.trim(),
        categoryId: parsed.data.categoryId ?? null,
        accountId: null,
        isRecurring,
        recurrenceIntervalValue: intervalValue,
        recurrenceIntervalUnit: intervalUnit,
      })
      .onConflictDoUpdate({
        target: merchantRules.matchPattern,
        set: {
          normalizedMerchant: parsed.data.merchant.trim(),
          categoryId: parsed.data.categoryId ?? null,
          accountId: null,
          isRecurring,
          recurrenceIntervalValue: intervalValue,
          recurrenceIntervalUnit: intervalUnit,
          updatedAt: new Date(),
        },
      });
  }

  return NextResponse.json({ transaction: created }, { status: 201 });
}
