import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { merchantRules } from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { id } = await context.params;
  const db = await getDb();
  const deleted = await db
    .delete(merchantRules)
    .where(eq(merchantRules.id, id))
    .returning();

  if (deleted.length === 0) {
    return NextResponse.json(
      { error: "Regel nicht gefunden." },
      { status: 404 }
    );
  }

  return NextResponse.json({ deletedId: id });
}
