import crypto from "node:crypto";
import { parseBerlinDateTime } from "@/lib/finance/timezone";
import { parseNumberStringToCents } from "@/lib/finance/money";
import {
  providerToAccountId,
  suggestCategoryId,
  type ProviderKind,
} from "@/lib/parser/notification-parser";
import type { AppDatabase } from "@/db/client";
import {
  importRuns,
  rawNotifications,
  transactions,
  transactionSources,
} from "@/db/schema";
import { eq } from "drizzle-orm";

export interface CsvImportResult {
  importRunId: string;
  totalRows: number;
  importedRows: number;
  skippedDuplicates: number;
  reviewRows: number;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function detectDelimiter(headerLine: string): string {
  const semiCount = (headerLine.match(/;/g) ?? []).length;
  const commaCount = (headerLine.match(/,/g) ?? []).length;
  return semiCount >= commaCount ? ";" : ",";
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const lower = headers.map((h) => h.toLowerCase().replace(/[^a-zäöüß0-9]/g, ""));
  for (const c of candidates) {
    const idx = lower.findIndex((h) => h.includes(c));
    if (idx !== -1) return idx;
  }
  return -1;
}

function sha256(val: string): string {
  return crypto.createHash("sha256").update(val, "utf8").digest("hex");
}

/**
 * Imports a German or international bank statement CSV (N26, comdirect, Trade Republic, generic)
 * idempotently into raw_notifications + transactions.
 */
export async function importBankCsv(
  db: AppDatabase,
  params: {
    csvContent: string;
    accountProvider: ProviderKind;
  }
): Promise<CsvImportResult> {
  const normalized = params.csvContent
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .trim();
  const lines = normalized.split("\n").filter((l) => l.trim().length > 0);

  const importRunId = `imp_${crypto.randomUUID()}`;
  const startedAt = new Date();
  await db.insert(importRuns).values({
    id: importRunId,
    sourceType: "csv_import",
    status: "running",
    startedAt,
    totalEntries: Math.max(0, lines.length - 1),
  });

  if (lines.length < 2) {
    await db
      .update(importRuns)
      .set({
        status: "failed",
        finishedAt: new Date(),
        errorCount: 1,
        errorMessage: "CSV enthält keine Datenzeilen",
      })
      .where(eq(importRuns.id, importRunId));
    return {
      importRunId,
      totalRows: 0,
      importedRows: 0,
      skippedDuplicates: 0,
      reviewRows: 0,
    };
  }

  const delimiter = detectDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delimiter);

  const dateCol = findColumnIndex(headers, [
    "buchungstag",
    "datum",
    "wertstellung",
    "date",
    "valuta",
  ]);
  const amountCol = findColumnIndex(headers, [
    "betrag",
    "umsatz",
    "amount",
    "summe",
  ]);
  const currencyCol = findColumnIndex(headers, ["währung", "currency", "whrg"]);
  const merchantCol = findColumnIndex(headers, [
    "empfänger",
    "zahlungsempfänger",
    "auftraggeber",
    "händler",
    "payee",
    "merchant",
    "name",
  ]);
  const purposeCol = findColumnIndex(headers, [
    "verwendungszweck",
    "buchungstext",
    "beschreibung",
    "reference",
    "note",
  ]);

  const accountId = providerToAccountId(params.accountProvider);
  const occurrenceCounts = new Map<string, number>();

  let importedRows = 0;
  let skippedDuplicates = 0;
  let reviewRows = 0;

  for (let i = 1; i < lines.length; i++) {
    const rawLine = lines[i];
    const cols = splitCsvLine(rawLine, delimiter);

    const dateStr = dateCol >= 0 ? cols[dateCol] ?? "" : "";
    const amountStr = amountCol >= 0 ? cols[amountCol] ?? "" : "";
    const currencyStr =
      currencyCol >= 0 && cols[currencyCol] ? cols[currencyCol].toUpperCase() : "EUR";
    const merchantRaw =
      (merchantCol >= 0 ? cols[merchantCol] : "") ||
      (purposeCol >= 0 ? cols[purposeCol] : "") ||
      "CSV-Buchung";
    const purposeRaw = purposeCol >= 0 ? cols[purposeCol] ?? "" : "";

    const contentHash = sha256(`csv|${params.accountProvider}|${rawLine}`);
    const rank = (occurrenceCounts.get(contentHash) ?? 0) + 1;
    occurrenceCounts.set(contentHash, rank);
    const entryKey = sha256(`${contentHash}#${rank}`);

    const existing = await db
      .select({ id: rawNotifications.id })
      .from(rawNotifications)
      .where(eq(rawNotifications.entryKey, entryKey))
      .limit(1);

    if (existing.length > 0) {
      skippedDuplicates++;
      continue;
    }

    const occurredAt = parseBerlinDateTime(dateStr);
    const trimmedAmt = amountStr.replace(/[€$£]|EUR|USD|GBP|CHF/gi, "").trim();
    const isNegative = trimmedAmt.startsWith("-") || trimmedAmt.endsWith("-");
    const unsignedAmt = trimmedAmt.replace(/[+-]/g, "").trim();
    const amountCents = parseNumberStringToCents(unsignedAmt);

    const rawId = `raw_${crypto.randomUUID()}`;

    if (!occurredAt || !amountCents || amountCents <= 0) {
      await db.insert(rawNotifications).values({
        id: rawId,
        entryKey,
        contentHash,
        occurrenceRank: rank,
        sourceApp: `csv:${params.accountProvider}`,
        receivedAt: occurredAt ?? new Date(),
        title: merchantRaw.slice(0, 80),
        rawText: rawLine,
        importRunId,
        parserStatus: "needs_review",
        parserReason: "CSV-Zeile hat ungültiges Datum oder ungültigen Betrag",
      });
      reviewRows++;
      continue;
    }

    const combinedText = `${merchantRaw} ${purposeRaw}`.toLowerCase();
    let type: "income" | "expense" | "refund" | "transfer" = isNegative
      ? "expense"
      : "income";
    if (/\b(umbuchung|übertrag|tagesgeld|verrechnungskonto)\b/i.test(combinedText)) {
      type = "transfer";
    } else if (!isNegative && /\b(erstattung|rückzahlung|refund)\b/i.test(combinedText)) {
      type = "refund";
    }

    const categoryId = suggestCategoryId(merchantRaw, purposeRaw, type);

    await db.insert(rawNotifications).values({
      id: rawId,
      entryKey,
      contentHash,
      occurrenceRank: rank,
      sourceApp: `csv:${params.accountProvider}`,
      receivedAt: occurredAt,
      title: merchantRaw.slice(0, 80),
      rawText: rawLine,
      importRunId,
      parserStatus: "parsed",
    });

    const txId = `tx_${crypto.randomUUID()}`;
    await db.insert(transactions).values({
      id: txId,
      occurredAt,
      amountCents,
      currency: currencyStr,
      type,
      merchant: merchantRaw.slice(0, 80),
      note: purposeRaw.slice(0, 240),
      categoryId,
      accountId,
      status: "confirmed",
      isManual: false,
      manualOverrideFields: [],
      isDemo: false,
    });

    await db.insert(transactionSources).values({
      id: `src_${crypto.randomUUID()}`,
      transactionId: txId,
      rawNotificationId: rawId,
      relation: "primary",
    });

    importedRows++;
  }

  await db
    .update(importRuns)
    .set({
      status: "success",
      finishedAt: new Date(),
      newEntries: importedRows + reviewRows,
      createdTransactions: importedRows,
      reviewEntries: reviewRows,
      checkpoint: { delimiter, rowCount: lines.length - 1 },
    })
    .where(eq(importRuns.id, importRunId));

  return {
    importRunId,
    totalRows: lines.length - 1,
    importedRows,
    skippedDuplicates,
    reviewRows,
  };
}
