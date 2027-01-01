import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { requireOwnerSession } from "@/lib/auth";
import {
  generateExcelTemplateBuffer,
  importExcelWorkbook,
  inspectExcelWorkbook,
} from "@/lib/importer/excel-importer";
import type { ProviderKind } from "@/lib/parser/notification-parser";

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
const ALLOWED_PROVIDERS = new Set<ProviderKind>([
  "n26",
  "comdirect",
  "trade_republic",
  "paypal",
  "other",
]);

export async function GET() {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const buffer = await generateExcelTemplateBuffer();
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition":
        'attachment; filename="haushaltsbuch-jahresdaten-vorlage.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json(
      { error: "Ungültige Form-Daten." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Bitte eine .xlsx-Excel-Datei auswählen." },
      { status: 400 }
    );
  }

  if (file.size === 0 || file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: "Dateigröße ungültig (max. 15 MB)." },
      { status: 400 }
    );
  }

  const mode = String(formData.get("mode") || "import");
  const buffer = Buffer.from(await file.arrayBuffer());

  try {
    if (mode === "inspect") {
      const inspection = await inspectExcelWorkbook(buffer);
      return NextResponse.json(inspection);
    }

    const rawSheetNames = formData.get("sheetNames");
    let sheetNames: string[] | undefined;
    if (typeof rawSheetNames === "string" && rawSheetNames.trim()) {
      const parsed = JSON.parse(rawSheetNames) as unknown;
      if (Array.isArray(parsed)) {
        sheetNames = parsed.filter((s): s is string => typeof s === "string");
      }
    }

    const rawProvider = String(formData.get("defaultProvider") || "other");
    const defaultProvider: ProviderKind = ALLOWED_PROVIDERS.has(
      rawProvider as ProviderKind
    )
      ? (rawProvider as ProviderKind)
      : "other";

    const rawMaxMonth = formData.get("maxMonth");
    const maxMonth =
      typeof rawMaxMonth === "string" && /^\d{4}-\d{2}$/.test(rawMaxMonth.trim())
        ? rawMaxMonth.trim()
        : null;

    const db = await getDb();
    const result = await importExcelWorkbook(db, {
      buffer,
      sheetNames,
      defaultProvider,
      maxMonth,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Excel-Datei konnte nicht gelesen werden: ${err.message}`
            : "Excel-Datei konnte nicht gelesen werden. Bitte als .xlsx speichern.",
      },
      { status: 400 }
    );
  }
}
