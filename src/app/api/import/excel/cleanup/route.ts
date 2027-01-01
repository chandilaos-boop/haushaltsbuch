import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireOwnerSession } from "@/lib/auth";
import {
  cleanupExcelImportTransactions,
  previewExcelImportCleanup,
} from "@/lib/importer/excel-importer";

const querySchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "Ungültiger Monat (YYYY-MM)."),
  scope: z.enum(["month", "from_month"]).default("month"),
});

export async function GET(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    month: url.searchParams.get("month") ?? "",
    scope: url.searchParams.get("scope") ?? "month",
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Ungültige Parameter.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const preview = await previewExcelImportCleanup(db, parsed.data);
  return NextResponse.json(preview);
}

export async function POST(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const body = await request.json().catch(() => null);
  const parsed = querySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Ungültige Parameter.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const result = await cleanupExcelImportTransactions(db, parsed.data);
  return NextResponse.json(result);
}
