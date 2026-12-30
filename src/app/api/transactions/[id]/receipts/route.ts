import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { transactionReceipts, transactions } from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

const MAX_FILE_BYTES = 6 * 1024 * 1024; // 6 MB

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { id } = await context.params;
  const db = await getDb();

  const rows = await db
    .select({
      id: transactionReceipts.id,
      transactionId: transactionReceipts.transactionId,
      fileName: transactionReceipts.fileName,
      mimeType: transactionReceipts.mimeType,
      sizeBytes: transactionReceipts.sizeBytes,
      createdAt: transactionReceipts.createdAt,
    })
    .from(transactionReceipts)
    .where(eq(transactionReceipts.transactionId, id))
    .orderBy(asc(transactionReceipts.createdAt));

  return NextResponse.json({ receipts: rows });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { id } = await context.params;
  const db = await getDb();

  const existingTx = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(eq(transactions.id, id))
    .limit(1);

  if (existingTx.length === 0) {
    return NextResponse.json(
      { error: "Transaktion nicht gefunden." },
      { status: 404 }
    );
  }

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Keine Bilddatei übermittelt." },
      { status: 400 }
    );
  }

  const mimeType = (file.type || "image/jpeg").toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return NextResponse.json(
      { error: "Nur Bilddateien (JPG, PNG, WebP) werden unterstützt." },
      { status: 400 }
    );
  }

  const arrayBuf = await file.arrayBuffer();
  if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: "Bild ist leer oder größer als 6 MB." },
      { status: 400 }
    );
  }

  const base64 = Buffer.from(arrayBuf).toString("base64");
  const safeFileName =
    (file.name || "beleg.jpg").replace(/[^a-zA-Z0-9._\-äöüÄÖÜß ]/g, "_").slice(0, 100) ||
    "beleg.jpg";

  const [created] = await db
    .insert(transactionReceipts)
    .values({
      id: `rcpt_${crypto.randomUUID()}`,
      transactionId: id,
      fileName: safeFileName,
      mimeType,
      sizeBytes: arrayBuf.byteLength,
      imageData: base64,
    })
    .returning();

  return NextResponse.json(
    {
      receipt: {
        id: created.id,
        transactionId: created.transactionId,
        fileName: created.fileName,
        mimeType: created.mimeType,
        sizeBytes: created.sizeBytes,
        createdAt: created.createdAt,
      },
    },
    { status: 201 }
  );
}
