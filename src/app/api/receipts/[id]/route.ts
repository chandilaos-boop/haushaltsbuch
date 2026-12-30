import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { transactionReceipts } from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { id } = await context.params;
  const db = await getDb();

  const rows = await db
    .select()
    .from(transactionReceipts)
    .where(eq(transactionReceipts.id, id))
    .limit(1);

  if (rows.length === 0) {
    return new NextResponse(null, { status: 404 });
  }

  const receipt = rows[0];
  const bytes = Buffer.from(receipt.imageData, "base64");

  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": receipt.mimeType || "image/jpeg",
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { id } = await context.params;
  const db = await getDb();

  const deleted = await db
    .delete(transactionReceipts)
    .where(eq(transactionReceipts.id, id))
    .returning();

  if (deleted.length === 0) {
    return NextResponse.json(
      { error: "Beleg nicht gefunden." },
      { status: 404 }
    );
  }

  return NextResponse.json({ deletedId: id });
}
