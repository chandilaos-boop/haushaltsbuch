import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireOwnerSession } from "@/lib/auth";
import {
  decodeStatementBuffer,
  importBankCsv,
  importTradeRepublicPdf,
} from "@/lib/importer/csv-importer";
import type { ProviderKind } from "@/lib/parser/notification-parser";

const providerSchema = z.enum([
  "auto",
  "n26",
  "comdirect",
  "trade_republic",
  "paypal",
  "other",
]);

const csvBodySchema = z.object({
  csvContent: z.string().min(1),
  accountProvider: providerSchema.default("auto"),
  monthFilter: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .nullable()
    .optional(),
});

export async function POST(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const contentType = request.headers.get("content-type") ?? "";
  const db = await getDb();

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Keine Datei übermittelt." },
        { status: 400 }
      );
    }

    const rawProvider = String(formData.get("accountProvider") ?? "auto");
    const providerParsed = providerSchema.safeParse(rawProvider);
    const accountProvider: ProviderKind | "auto" = providerParsed.success
      ? providerParsed.data
      : "auto";

    const rawMonth = String(formData.get("monthFilter") ?? "").trim();
    const monthFilter = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : null;

    const bytes = new Uint8Array(await file.arrayBuffer());
    const isPdf =
      file.name.toLowerCase().endsWith(".pdf") ||
      file.type === "application/pdf" ||
      (bytes.length >= 4 &&
        bytes[0] === 0x25 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x44 &&
        bytes[3] === 0x46);

    try {
      if (isPdf) {
        const result = await importTradeRepublicPdf(db, {
          pdfBytes: bytes,
          monthFilter,
        });
        return NextResponse.json(result);
      }

      const csvContent = decodeStatementBuffer(bytes);
      const result = await importBankCsv(db, {
        csvContent,
        accountProvider,
        monthFilter,
      });
      return NextResponse.json(result);
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Kontoauszug konnte nicht verarbeitet werden.",
        },
        { status: 400 }
      );
    }
  }

  const body = await request.json().catch(() => null);
  const parsed = csvBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Ungültiger CSV-Import.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const result = await importBankCsv(db, parsed.data);
  return NextResponse.json(result);
}
