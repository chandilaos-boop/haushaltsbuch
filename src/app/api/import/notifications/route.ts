import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db/client";
import { isAuthenticatedSession, verifyImportBearerToken } from "@/lib/auth";
import { ingestMarkdownContent } from "@/lib/importer/ingest-service";

const importBodySchema = z.object({
  content: z.string(),
  sourceType: z
    .enum(["markdown_watcher", "iphone_webhook", "manual_upload"])
    .optional()
    // Der iPhone-Kurzbefehl sendet nur "content" mit einer einzelnen Meldung
    .default("iphone_webhook"),
  checkpoint: z.record(z.unknown()).nullable().optional(),
});

export async function POST(request: Request) {
  const hasImportToken = verifyImportBearerToken(
    request.headers.get("authorization")
  );
  const hasOwnerSession = hasImportToken ? false : await isAuthenticatedSession();

  if (!hasImportToken && !hasOwnerSession) {
    return NextResponse.json(
      { error: "Zugriff verweigert. Gültiger Import-Token oder Sitzung erforderlich." },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = importBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Ungültiger Import-Payload.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const result = await ingestMarkdownContent(db, {
    content: parsed.data.content,
    sourceType: parsed.data.sourceType,
    checkpoint: parsed.data.checkpoint ?? null,
  });

  return NextResponse.json(result);
}
