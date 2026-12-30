import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { requireOwnerSession } from "@/lib/auth";
import { syncDefaultMerchantRules } from "@/lib/finance/sync-default-rules";

export async function POST(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const body = (await request.json().catch(() => ({}))) as {
    applyToExisting?: boolean;
  };
  const applyToExisting = body.applyToExisting !== false;

  try {
    const db = await getDb();
    const result = await syncDefaultMerchantRules(db, { applyToExisting });
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Unbekannter Fehler beim Anwenden der Regeln.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
