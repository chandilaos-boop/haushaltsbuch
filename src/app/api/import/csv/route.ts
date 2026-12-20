import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireOwnerSession } from "@/lib/auth";
import { importBankCsv } from "@/lib/importer/csv-importer";

const csvBodySchema = z.object({
  csvContent: z.string().min(1),
  accountProvider: z.enum(["n26", "comdirect", "trade_republic", "paypal", "other"]),
});

export async function POST(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const body = await request.json().catch(() => null);
  const parsed = csvBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Ungültiger CSV-Import.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const result = await importBankCsv(db, parsed.data);
  return NextResponse.json(result);
}
