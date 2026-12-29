import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import {
  rawNotifications,
  transactions,
  transactionSources,
} from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";
import { parseBerlinDateTime } from "@/lib/finance/timezone";
import { TRANSACTION_TYPE_VALUES } from "@/lib/finance/transaction-types";

const resolveSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("ignore"),
  }),
  z.object({
    action: z.literal("create_transaction"),
    occurredAt: z.string().optional(),
    amountCents: z.number().int().positive(),
    currency: z.string().min(3).max(5).default("EUR"),
    type: z.enum(TRANSACTION_TYPE_VALUES),
    merchant: z.string().min(1).max(120),
    note: z.string().max(400).optional().default(""),
    categoryId: z.string().nullable().optional(),
    accountId: z.string().nullable().optional(),
  }),
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = resolveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Ungültige Prüflisten-Aktion.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const rows = await db
    .select()
    .from(rawNotifications)
    .where(eq(rawNotifications.id, id))
    .limit(1);

  if (rows.length === 0) {
    return NextResponse.json(
      { error: "Rohmeldung nicht gefunden." },
      { status: 404 }
    );
  }

  const raw = rows[0];

  if (parsed.data.action === "ignore") {
    await db
      .update(rawNotifications)
      .set({
        parserStatus: "ignored",
        parserReason: "Manuell ignoriert",
      })
      .where(eq(rawNotifications.id, id));
    return NextResponse.json({ status: "ignored", rawNotificationId: id });
  }

  const occurredAt = parsed.data.occurredAt
    ? parseBerlinDateTime(parsed.data.occurredAt) ?? raw.receivedAt
    : raw.receivedAt;

  const txId = `tx_${crypto.randomUUID()}`;
  const [tx] = await db
    .insert(transactions)
    .values({
      id: txId,
      occurredAt,
      amountCents: parsed.data.amountCents,
      currency: parsed.data.currency.toUpperCase(),
      type: parsed.data.type,
      merchant: parsed.data.merchant.trim(),
      note: parsed.data.note.trim(),
      categoryId: parsed.data.categoryId ?? null,
      accountId: parsed.data.accountId ?? "acc_other",
      status: "confirmed",
      isManual: false,
      manualOverrideFields: [
        "amountCents",
        "currency",
        "type",
        "merchant",
        "categoryId",
        "accountId",
        "status",
      ],
      isDemo: false,
    })
    .returning();

  await db.insert(transactionSources).values({
    id: `src_${crypto.randomUUID()}`,
    transactionId: txId,
    rawNotificationId: id,
    relation: "primary",
  });

  await db
    .update(rawNotifications)
    .set({
      parserStatus: "parsed",
      parserReason: "Manuell geprüft und übernommen",
    })
    .where(eq(rawNotifications.id, id));

  return NextResponse.json({ status: "resolved", transaction: tx }, { status: 201 });
}
