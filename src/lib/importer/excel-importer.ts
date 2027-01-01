import crypto from "node:crypto";
import ExcelJS from "exceljs";
import { and, eq, gte, inArray, like, lt } from "drizzle-orm";
import type { AppDatabase } from "@/db/client";
import {
  accounts,
  categories,
  importRuns,
  rawNotifications,
  transactions,
  transactionSources,
} from "@/db/schema";
import {
  berlinWallTimeToUtc,
  getBerlinMonthKey,
  getBerlinMonthRange,
  parseBerlinDateTime,
} from "@/lib/finance/timezone";
import { parseNumberStringToCents } from "@/lib/finance/money";
import {
  providerToAccountId,
  suggestCategoryId,
  type ProviderKind,
} from "@/lib/parser/notification-parser";

export interface ExcelSheetSummary {
  name: string;
  detected: boolean;
  headerRowNumber: number | null;
  estimatedDataRows: number;
  headers: string[];
}

export interface ExcelInspectResult {
  sheets: ExcelSheetSummary[];
}

export interface ExcelImportResult {
  importRunId: string;
  processedSheets: string[];
  totalRows: number;
  importedRows: number;
  skippedDuplicates: number;
  skippedFiltered: number;
  skippedSummaryRows: number;
  reviewRows: number;
}

export interface ExcelCleanupResult {
  month: string;
  scope: "month" | "from_month";
  excelTransactionCount: number;
  otherTransactionCount: number;
  deletedTransactions: number;
  deletedRawNotifications: number;
}

const DATE_HEADER_CANDIDATES = [
  "buchungstag",
  "datum",
  "wertstellung",
  "valuta",
  "date",
  "tag",
];
const AMOUNT_HEADER_CANDIDATES = [
  "betrag",
  "umsatz",
  "amount",
  "summe",
  "wert",
  "euro",
];
const CURRENCY_HEADER_CANDIDATES = ["währung", "waehrung", "currency", "whrg"];
const TYPE_HEADER_CANDIDATES = ["typ", "art", "type", "richtung"];
const MERCHANT_HEADER_CANDIDATES = [
  "händler",
  "haendler",
  "empfänger",
  "empfaenger",
  "zahlungsempfänger",
  "auftraggeber",
  "beschreibung",
  "posten",
  "bezeichnung",
  "titel",
  "payee",
  "merchant",
  "name",
];
const CATEGORY_HEADER_CANDIDATES = ["kategorie", "category", "rubrik", "gruppe"];
const ACCOUNT_HEADER_CANDIDATES = ["konto", "bank", "account", "quelle", "zahlungsmittel"];
const NOTE_HEADER_CANDIDATES = [
  "notiz",
  "verwendungszweck",
  "kommentar",
  "buchungstext",
  "bemerkung",
  "note",
];

const SUMMARY_ROW_RE =
  /^(gesamt|gesamtsumme|gesamtausgaben|gesamteinnahmen|summe|subtotal|zwischensumme|total|differenz|bilanz|saldo|übertrag|monat|monats-?übersicht)$/i;

const MATRIX_SECTION_HEADERS = new Set([
  "einkommen",
  "arbeit",
  "sonstiges",
  "fixkosten",
  "wohnen",
  "versicherungen",
  "verträge",
  "abos",
  "variable kosten",
]);

const MATRIX_SKIP_LABELS = new Set([
  "gesamte einnahmen",
  "wohnen gesamt",
  "versicherungen gesamt",
  "verträge gesamt",
  "abos gesamt",
  "gesamt",
  "davon fix",
  "davon variabel",
  "gesamte ausgaben",
  "einnahmen - ausgaben",
  "prozent",
  "sparrate",
  "sparquote",
]);

function detectMatrixMonthColumns(
  sheet: ExcelJS.Worksheet
): Array<{ col: number; year: number; month: number }> {
  const row1 = sheet.getRow(1);
  const months: Array<{ col: number; year: number; month: number }> = [];
  for (let c = 2; c <= Math.min(20, sheet.columnCount); c++) {
    const val = unwrapCellValue(row1.getCell(c).value);
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      months.push({
        col: c,
        year: val.getUTCFullYear(),
        month: val.getUTCMonth() + 1,
      });
    }
  }
  return months.length >= 3 ? months : [];
}

function mapMatrixCategory(label: string, section: string): string {
  const l = label.toLowerCase();
  const s = section.toLowerCase();

  if (s === "einkommen" || s === "arbeit") {
    if (l.includes("lehrkräfte") || l.includes("gehalt")) return "cat_gehalt";
    if (l.includes("nachhilfe")) return "cat_nachhilfe";
    if (l.includes("verkauf") || l.includes("verkäufe")) return "cat_verkaeufe";
    if (
      l.includes("zins") ||
      l.includes("dividende") ||
      l.includes("kapitalertr")
    ) {
      return "cat_kapitalertraege";
    }
    if (
      l.includes("bonus") ||
      l.includes("saveback") ||
      l.includes("cashback")
    ) {
      return "cat_bonusprogramme";
    }
    return "cat_einnahmen_sonstige";
  }
  if (s === "transfer") return "cat_transfer";
  if (l.includes("schuldentilgung") || l.includes("kfw") || l.includes("studierendenwerk")) {
    return "cat_schuldentilgung";
  }
  if (
    l.includes("zu depot") ||
    l.includes("aus depot") ||
    l.includes("invest") ||
    l.includes("sparplan")
  ) {
    return "cat_investitionen";
  }
  if (l.includes("sparen") || l.includes("immobilienkonto") || l.includes("notgroschen")) {
    return "cat_sparen";
  }

  // Fixkosten-Blöcke
  if (s === "wohnen") return "cat_wohnen";
  if (s === "versicherungen") return "cat_versicherungen";
  if (s === "verträge") return "cat_vertraege";
  if (s === "abos") return "cat_abos";

  // Variable Kosten (1:1-Mapping auf neue Kategorien)
  if (l === "lebensmittel" || l.includes("nahrungsergänzung")) return "cat_lebensmittel";
  if (l.includes("auswärts essen") || l.includes("restaurant")) return "cat_auswaerts";
  if (l.includes("haushalt") || l.includes("hygiene") || l.includes("garten")) {
    return "cat_haushalt_hygiene";
  }
  if (l.includes("technik") || l.includes("technische geräte")) return "cat_technik";
  if (l.includes("kleidung")) return "cat_kleidung";
  if (l.includes("urlaub") || l.includes("reisen")) return "cat_urlaub_reisen";
  if (
    l.includes("sport") ||
    l.includes("fahrrad") ||
    l.includes("wellness") ||
    l.includes("wellhub") ||
    l.includes("fit+fun") ||
    l.includes("hochschulsport")
  ) {
    return "cat_sport";
  }
  if (l.includes("unterhaltung")) return "cat_unterhaltung";
  if (l.includes("geschenke")) return "cat_geschenke";
  if (l.includes("mobilität") || l.includes("bahncard") || l.includes("d-ticket")) {
    return "cat_mobilitaet";
  }
  if (l.includes("medizin")) return "cat_medizinisches";
  if (l.includes("werbungskosten")) return "cat_werbungskosten";
  if (l.includes("bildung")) return "cat_bildung";
  if (l.includes("ausrüstung")) return "cat_sonstiges";

  return "cat_sonstiges";
}

function sha256(val: string): string {
  return crypto.createHash("sha256").update(val, "utf8").digest("hex");
}

function stripEmojis(text: string): string {
  return text
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeHeader(value: string): string {
  return stripEmojis(value)
    .toLowerCase()
    .replace(/[^a-zäöüß0-9]/g, "");
}

function unwrapCellValue(val: ExcelJS.CellValue): unknown {
  if (val === null || val === undefined) return null;
  if (typeof val === "object") {
    if (val instanceof Date) return val;
    if ("result" in val && val.result !== undefined) {
      return val.result;
    }
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text).join("");
    }
    if ("text" in val && typeof val.text === "string") {
      return val.text;
    }
  }
  return val;
}

function cellToString(val: ExcelJS.CellValue): string {
  const unwrapped = unwrapCellValue(val);
  if (unwrapped === null || unwrapped === undefined) return "";
  if (unwrapped instanceof Date) {
    const y = unwrapped.getUTCFullYear();
    const m = String(unwrapped.getUTCMonth() + 1).padStart(2, "0");
    const d = String(unwrapped.getUTCDate()).padStart(2, "0");
    return `${d}.${m}.${y}`;
  }
  return String(unwrapped).trim();
}

function findColumn(headers: string[], candidates: string[]): number {
  const normalized = headers.map(normalizeHeader);
  for (const c of candidates) {
    const idx = normalized.findIndex((h) => h === c || h.includes(c));
    if (idx !== -1) return idx;
  }
  return -1;
}

function detectHeaderRow(sheet: ExcelJS.Worksheet): {
  headerRowNumber: number;
  headers: string[];
  dateCol: number;
  amountCol: number;
} | null {
  const maxScan = Math.min(12, sheet.rowCount);
  for (let r = 1; r <= maxScan; r++) {
    const row = sheet.getRow(r);
    const values: string[] = [];
    const colCount = Math.max(row.cellCount, row.actualCellCount);
    for (let c = 1; c <= colCount; c++) {
      values.push(cellToString(row.getCell(c).value));
    }
    const dateCol = findColumn(values, DATE_HEADER_CANDIDATES);
    const amountCol = findColumn(values, AMOUNT_HEADER_CANDIDATES);
    if (dateCol !== -1 && amountCol !== -1) {
      return {
        headerRowNumber: r,
        headers: values,
        dateCol,
        amountCol,
      };
    }
  }
  return null;
}

function parseExcelDate(val: ExcelJS.CellValue): Date | null {
  const unwrapped = unwrapCellValue(val);
  if (unwrapped === null || unwrapped === undefined) return null;

  if (unwrapped instanceof Date && !Number.isNaN(unwrapped.getTime())) {
    // Excel stores date-only cells as UTC midnight -> preserve calendar day in Europe/Berlin
    return berlinWallTimeToUtc(
      unwrapped.getUTCFullYear(),
      unwrapped.getUTCMonth() + 1,
      unwrapped.getUTCDate(),
      12,
      0,
      0
    );
  }

  if (typeof unwrapped === "number" && Number.isFinite(unwrapped) && unwrapped > 20000 && unwrapped < 80000) {
    // Excel serial date (epoch 1899-12-30)
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(unwrapped) * 86400 * 1000;
    const d = new Date(utcMs);
    return berlinWallTimeToUtc(
      d.getUTCFullYear(),
      d.getUTCMonth() + 1,
      d.getUTCDate(),
      12,
      0,
      0
    );
  }

  if (typeof unwrapped === "string") {
    return parseBerlinDateTime(unwrapped);
  }

  return null;
}

function parseExcelAmount(val: ExcelJS.CellValue): {
  amountCents: number;
  isNegative: boolean;
  hasExplicitSign: boolean;
} | null {
  const unwrapped = unwrapCellValue(val);
  if (unwrapped === null || unwrapped === undefined) return null;

  if (typeof unwrapped === "number" && Number.isFinite(unwrapped)) {
    const cents = Math.round(Math.abs(unwrapped) * 100);
    if (cents <= 0) return null;
    return {
      amountCents: cents,
      isNegative: unwrapped < 0,
      hasExplicitSign: unwrapped < 0,
    };
  }

  if (typeof unwrapped === "string") {
    const trimmed = unwrapped
      .replace(/[€$£]|EUR|USD|GBP|CHF/gi, "")
      .replace(/\u2212/g, "-")
      .trim();
    if (!trimmed) return null;
    const isNegative = trimmed.startsWith("-") || trimmed.endsWith("-");
    const hasExplicitSign =
      isNegative || trimmed.startsWith("+") || trimmed.endsWith("+");
    const unsigned = trimmed.replace(/[+-]/g, "").trim();
    const cents = parseNumberStringToCents(unsigned);
    if (!cents || cents <= 0) return null;
    return { amountCents: cents, isNegative, hasExplicitSign };
  }

  return null;
}

function parseExplicitType(
  raw: string
): "income" | "expense" | "refund" | "transfer" | null {
  const s = stripEmojis(raw).toLowerCase();
  if (!s) return null;
  if (/^(einnahme|einnahmen|income|gehalt|gutschrift|eingang|\+)$/.test(s)) {
    return "income";
  }
  if (/^(ausgabe|ausgaben|expense|zahlung|belastung|-)$/.test(s)) {
    return "expense";
  }
  if (/^(erstattung|rückzahlung|rueckzahlung|rückerstattung|refund)$/.test(s)) {
    return "refund";
  }
  if (/^(transfer|umbuchung|übertrag|uebertrag|intern)$/.test(s)) {
    return "transfer";
  }
  return null;
}

function matchCategoryId(
  rawCategory: string,
  existingCategories: Array<{ id: string; name: string }>,
  merchant: string,
  note: string,
  type: "income" | "expense" | "refund" | "transfer"
): string {
  const cleaned = stripEmojis(rawCategory).toLowerCase();
  if (cleaned) {
    const exact = existingCategories.find(
      (c) => c.name.toLowerCase() === cleaned
    );
    if (exact) return exact.id;

    const partial = existingCategories.find(
      (c) =>
        c.name.toLowerCase().includes(cleaned) ||
        cleaned.includes(c.name.toLowerCase())
    );
    if (partial) return partial.id;
  }
  return suggestCategoryId(merchant, `${rawCategory} ${note}`, type);
}

function matchAccountId(
  rawAccount: string,
  existingAccounts: Array<{ id: string; name: string; provider: string }>,
  defaultProvider: ProviderKind
): string {
  const cleaned = stripEmojis(rawAccount).toLowerCase();
  if (cleaned) {
    if (/\b(bar|bargeld|cash)\b/i.test(cleaned)) return "acc_cash";
    const found = existingAccounts.find(
      (a) =>
        a.name.toLowerCase() === cleaned ||
        a.provider.toLowerCase() === cleaned ||
        cleaned.includes(a.name.toLowerCase())
    );
    if (found) return found.id;
  }
  return providerToAccountId(defaultProvider);
}

async function loadWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  // ExcelJS expects ArrayBuffer or Buffer
  await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  return wb;
}

export async function inspectExcelWorkbook(
  buffer: Buffer
): Promise<ExcelInspectResult> {
  const wb = await loadWorkbook(buffer);
  const sheets: ExcelSheetSummary[] = [];

  for (const ws of wb.worksheets) {
    const matrixCols = detectMatrixMonthColumns(ws);
    if (matrixCols.length >= 3) {
      let nonEmptyCells = 0;
      for (let r = 2; r <= ws.rowCount; r++) {
        const label = stripEmojis(cellToString(ws.getRow(r).getCell(1).value)).toLowerCase();
        if (!label || MATRIX_SKIP_LABELS.has(label) || MATRIX_SECTION_HEADERS.has(label)) {
          continue;
        }
        for (const mc of matrixCols) {
          const parsedAmt = parseExcelAmount(ws.getRow(r).getCell(mc.col).value);
          if (parsedAmt && parsedAmt.amountCents > 0) nonEmptyCells++;
        }
      }
      sheets.push({
        name: ws.name,
        detected: true,
        headerRowNumber: 1,
        estimatedDataRows: nonEmptyCells,
        headers: ["Monatsmatrix (Jan–Dez)"],
      });
      continue;
    }

    const detected = detectHeaderRow(ws);
    if (!detected) {
      sheets.push({
        name: ws.name,
        detected: false,
        headerRowNumber: null,
        estimatedDataRows: 0,
        headers: [],
      });
      continue;
    }

    let dataRows = 0;
    for (let r = detected.headerRowNumber + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const firstCell = stripEmojis(cellToString(row.getCell(1).value));
      if (/monats-?übersicht/i.test(firstCell)) break;
      const hasAny =
        cellToString(row.getCell(detected.dateCol + 1).value) !== "" ||
        cellToString(row.getCell(detected.amountCol + 1).value) !== "";
      if (hasAny) dataRows++;
    }

    sheets.push({
      name: ws.name,
      detected: true,
      headerRowNumber: detected.headerRowNumber,
      estimatedDataRows: dataRows,
      headers: detected.headers.filter(Boolean),
    });
  }

  return { sheets };
}

export async function importExcelWorkbook(
  db: AppDatabase,
  params: {
    buffer: Buffer;
    sheetNames?: string[];
    defaultProvider?: ProviderKind;
    maxMonth?: string | null;
  }
): Promise<ExcelImportResult> {
  const wb = await loadWorkbook(params.buffer);
  const defaultProvider = params.defaultProvider ?? "other";
  const normalizedMaxMonth =
    params.maxMonth && /^\d{4}-\d{2}$/.test(params.maxMonth)
      ? params.maxMonth
      : null;

  const importRunId = `imp_${crypto.randomUUID()}`;
  await db.insert(importRuns).values({
    id: importRunId,
    sourceType: "excel_import",
    status: "running",
    startedAt: new Date(),
  });

  const [allCategories, allAccounts, existingKeysRows] = await Promise.all([
    db.select().from(categories),
    db.select().from(accounts),
    db.select({ entryKey: rawNotifications.entryKey }).from(rawNotifications),
  ]);
  const existingKeys = new Set(existingKeysRows.map((r) => r.entryKey));

  const pendingRawInserts: Array<typeof rawNotifications.$inferInsert> = [];
  const pendingTxInserts: Array<typeof transactions.$inferInsert> = [];
  const pendingSourceInserts: Array<typeof transactionSources.$inferInsert> = [];

  async function flushBatches() {
    const CHUNK = 100;
    for (let i = 0; i < pendingRawInserts.length; i += CHUNK) {
      await db
        .insert(rawNotifications)
        .values(pendingRawInserts.slice(i, i + CHUNK))
        .onConflictDoNothing();
    }
    for (let i = 0; i < pendingTxInserts.length; i += CHUNK) {
      await db.insert(transactions).values(pendingTxInserts.slice(i, i + CHUNK));
    }
    for (let i = 0; i < pendingSourceInserts.length; i += CHUNK) {
      await db
        .insert(transactionSources)
        .values(pendingSourceInserts.slice(i, i + CHUNK))
        .onConflictDoNothing();
    }
  }

  const targetSheets = wb.worksheets.filter((ws) => {
    if (params.sheetNames && params.sheetNames.length > 0) {
      return params.sheetNames.includes(ws.name);
    }
    return detectMatrixMonthColumns(ws).length >= 3 || detectHeaderRow(ws) !== null;
  });

  const hasNachhilfeDetailSheet = targetSheets.some(
    (ws) => ws.name.toLowerCase() === "nachhilfe"
  );
  const hasVariableIncomeDetailSheet = targetSheets.some((ws) =>
    ws.name.toLowerCase().includes("einnahmen")
  );

  if (targetSheets.length === 0) {
    await db
      .update(importRuns)
      .set({
        status: "failed",
        finishedAt: new Date(),
        errorCount: 1,
        errorMessage:
          "Kein Tabellenblatt mit Datums- und Betragsspalte erkannt.",
      })
      .where(eq(importRuns.id, importRunId));
    return {
      importRunId,
      processedSheets: [],
      totalRows: 0,
      importedRows: 0,
      skippedDuplicates: 0,
      skippedFiltered: 0,
      skippedSummaryRows: 0,
      reviewRows: 0,
    };
  }

  const processedSheets: string[] = [];
  let totalRows = 0;
  let importedRows = 0;
  let skippedDuplicates = 0;
  let skippedFiltered = 0;
  let skippedSummaryRows = 0;
  let reviewRows = 0;

  const occurrenceCounts = new Map<string, number>();

  for (const ws of targetSheets) {
    // 1. Monthly matrix format (e.g. "Haushaltsbuch" sheet with Jan..Dez columns in row 1)
    const matrixCols = detectMatrixMonthColumns(ws);
    if (matrixCols.length >= 3) {
      processedSheets.push(ws.name);
      let currentMajor: "income" | "expense" | "transfer" = "income";
      let currentSection = "einkommen";

      for (let r = 2; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const rawLabel = stripEmojis(cellToString(row.getCell(1).value));
        const lowerLabel = rawLabel.toLowerCase();
        if (!rawLabel) continue;

        if (lowerLabel === "einkommen") {
          currentMajor = "income";
          currentSection = "einkommen";
          continue;
        }
        if (lowerLabel === "fixkosten") {
          currentMajor = "expense";
          currentSection = "fixkosten";
          continue;
        }
        if (lowerLabel === "variable kosten") {
          currentMajor = "expense";
          currentSection = "variable kosten";
          continue;
        }
        if (lowerLabel === "sparrate") {
          currentMajor = "transfer";
          currentSection = "transfer";
          continue;
        }
        if (
          MATRIX_SECTION_HEADERS.has(lowerLabel) &&
          !(lowerLabel === "sonstiges" && currentSection === "variable kosten")
        ) {
          currentSection = lowerLabel;
          continue;
        }
        if (MATRIX_SKIP_LABELS.has(lowerLabel)) {
          skippedSummaryRows++;
          continue;
        }

        // Prevent double counting when detail sheets are imported in the same workbook
        if (lowerLabel === "nachhilfe" && hasNachhilfeDetailSheet) {
          skippedSummaryRows++;
          continue;
        }
        if (lowerLabel === "variable einnahmen" && hasVariableIncomeDetailSheet) {
          skippedSummaryRows++;
          continue;
        }

        const txType: "income" | "expense" | "transfer" = currentMajor;
        const categoryId = mapMatrixCategory(rawLabel, currentSection);
        const accountId =
          txType === "income" ? "acc_comdirect" : providerToAccountId(defaultProvider);

        for (const mc of matrixCols) {
          const cellVal = row.getCell(mc.col).value;
          const parsedAmt = parseExcelAmount(cellVal);
          if (!parsedAmt || parsedAmt.amountCents <= 0) continue;

          totalRows++;
          const monthStr = `${mc.year}-${String(mc.month).padStart(2, "0")}`;
          if (normalizedMaxMonth && monthStr > normalizedMaxMonth) {
            skippedFiltered++;
            continue;
          }
          const canonicalRow = `matrix|${ws.name}|${monthStr}|${currentSection}|${rawLabel}|${parsedAmt.amountCents}`;
          const contentHash = sha256(canonicalRow);
          const rank = (occurrenceCounts.get(contentHash) ?? 0) + 1;
          occurrenceCounts.set(contentHash, rank);
          const entryKey = sha256(`${contentHash}#${rank}`);

          if (existingKeys.has(entryKey)) {
            skippedDuplicates++;
            continue;
          }
          existingKeys.add(entryKey);

          const occurredAt = berlinWallTimeToUtc(mc.year, mc.month, 1, 12, 0, 0);
          const rawId = `raw_${crypto.randomUUID()}`;
          const isFixkosten =
            txType === "expense" &&
            ["fixkosten", "wohnen", "versicherungen", "verträge", "abos"].includes(
              currentSection
            );

          pendingRawInserts.push({
            id: rawId,
            entryKey,
            contentHash,
            occurrenceRank: rank,
            sourceApp: `excel:${ws.name}`,
            receivedAt: occurredAt,
            title: rawLabel.slice(0, 80),
            rawText: canonicalRow,
            importRunId,
            parserStatus: "parsed",
          });

          const txId = `tx_${crypto.randomUUID()}`;
          pendingTxInserts.push({
            id: txId,
            occurredAt,
            amountCents: parsedAmt.amountCents,
            currency: "EUR",
            type: txType,
            merchant: rawLabel.slice(0, 120),
            note: `Excel-Jahresimport (${currentSection})`,
            categoryId,
            accountId,
            status: "confirmed",
            isManual: false,
            manualOverrideFields: [],
            isRecurring: isFixkosten,
            recurrenceIntervalValue: isFixkosten ? 1 : null,
            recurrenceIntervalUnit: isFixkosten ? "months" : null,
            isDemo: false,
          });

          pendingSourceInserts.push({
            id: `src_${crypto.randomUUID()}`,
            transactionId: txId,
            rawNotificationId: rawId,
            relation: "primary",
          });

          importedRows++;
        }
      }
      continue;
    }

    // 2. Row-based transaction sheet (e.g. "Buchungen", "Einnahmen (variabel)", "Nachhilfe")
    const headerInfo = detectHeaderRow(ws);
    if (!headerInfo) continue;

    processedSheets.push(ws.name);

    const { headerRowNumber, headers, dateCol, amountCol } = headerInfo;
    const currencyCol = findColumn(headers, CURRENCY_HEADER_CANDIDATES);
    const typeCol = findColumn(headers, TYPE_HEADER_CANDIDATES);
    const merchantCol = findColumn(headers, [
      ...MERCHANT_HEADER_CANDIDATES,
      "schüler",
      "schueler",
    ]);
    const categoryCol = findColumn(headers, CATEGORY_HEADER_CANDIDATES);
    const accountCol = findColumn(headers, ACCOUNT_HEADER_CANDIDATES);
    const noteCol = findColumn(headers, [...NOTE_HEADER_CANDIDATES, "bezahlt"]);
    const isIncomeSheet =
      ws.name.toLowerCase().includes("einnahmen") ||
      ws.name.toLowerCase().includes("nachhilfe");

    for (let r = headerRowNumber + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const firstCellText = stripEmojis(cellToString(row.getCell(1).value));
      // Stop cleanly before embedded monthly summary tables (e.g. "📊 Monats-Übersicht")
      if (/monats-?übersicht/i.test(firstCellText)) {
        skippedSummaryRows++;
        break;
      }

      const dateCell = row.getCell(dateCol + 1).value;
      const amountCell = row.getCell(amountCol + 1).value;
      const merchantRaw =
        merchantCol >= 0 ? cellToString(row.getCell(merchantCol + 1).value) : "";
      const categoryRaw =
        categoryCol >= 0 ? cellToString(row.getCell(categoryCol + 1).value) : "";
      const accountRaw =
        accountCol >= 0 ? cellToString(row.getCell(accountCol + 1).value) : "";
      const typeRaw =
        typeCol >= 0 ? cellToString(row.getCell(typeCol + 1).value) : "";
      const noteRaw =
        noteCol >= 0 ? cellToString(row.getCell(noteCol + 1).value) : "";
      const currencyRaw =
        currencyCol >= 0
          ? cellToString(row.getCell(currencyCol + 1).value).toUpperCase() || "EUR"
          : "EUR";

      const dateStr = cellToString(dateCell);
      const amountStr = cellToString(amountCell);

      // Skip completely empty rows
      if (!dateStr && !amountStr && !merchantRaw) {
        continue;
      }

      // Skip summary / subtotal rows (e.g. "Gesamt", "Summe")
      if (
        SUMMARY_ROW_RE.test(stripEmojis(dateStr)) ||
        SUMMARY_ROW_RE.test(stripEmojis(merchantRaw)) ||
        SUMMARY_ROW_RE.test(stripEmojis(categoryRaw))
      ) {
        skippedSummaryRows++;
        continue;
      }

      totalRows++;

      const canonicalRow = [
        ws.name,
        dateStr,
        typeRaw,
        amountStr,
        currencyRaw,
        merchantRaw,
        categoryRaw,
        accountRaw,
        noteRaw,
      ].join("|");

      const contentHash = sha256(`excel|${canonicalRow}`);
      const rank = (occurrenceCounts.get(contentHash) ?? 0) + 1;
      occurrenceCounts.set(contentHash, rank);
      const entryKey = sha256(`${contentHash}#${rank}`);

      if (existingKeys.has(entryKey)) {
        skippedDuplicates++;
        continue;
      }
      existingKeys.add(entryKey);

      const occurredAt = parseExcelDate(dateCell);
      const parsedAmt = parseExcelAmount(amountCell);
      if (
        normalizedMaxMonth &&
        occurredAt &&
        getBerlinMonthKey(occurredAt) > normalizedMaxMonth
      ) {
        skippedFiltered++;
        continue;
      }
      const rawId = `raw_${crypto.randomUUID()}`;

      if (!occurredAt || !parsedAmt) {
        pendingRawInserts.push({
          id: rawId,
          entryKey,
          contentHash,
          occurrenceRank: rank,
          sourceApp: `excel:${ws.name}`,
          receivedAt: occurredAt ?? new Date(),
          title: merchantRaw.slice(0, 80),
          rawText: canonicalRow,
          importRunId,
          parserStatus: "needs_review",
          parserReason: `Excel-Zeile ${r} (${ws.name}): Datum oder Betrag nicht eindeutig lesbar`,
        });
        reviewRows++;
        continue;
      }

      const explicitType = parseExplicitType(typeRaw);
      const combinedText = `${merchantRaw} ${categoryRaw} ${noteRaw}`.toLowerCase();
      let txType: "income" | "expense" | "refund" | "transfer";

      if (explicitType) {
        txType = explicitType;
      } else if (isIncomeSheet && !parsedAmt.isNegative) {
        txType = "income";
      } else if (
        /\b(umbuchung|übertrag|tagesgeld|verrechnungskonto)\b/i.test(combinedText)
      ) {
        txType = "transfer";
      } else if (
        !parsedAmt.isNegative &&
        /\b(erstattung|rückzahlung|refund)\b/i.test(combinedText)
      ) {
        txType = "refund";
      } else if (parsedAmt.isNegative) {
        txType = "expense";
      } else if (
        /\b(gehalt|lohn|einnahme|nachhilfe|dividende|zinsen|geschenk)\b/i.test(
          combinedText
        )
      ) {
        txType = "income";
      } else {
        // Unsigned positive values in personal expense tables default to expense unless clearly income
        txType = parsedAmt.hasExplicitSign ? "income" : "expense";
      }

      const isNachhilfeSheet = ws.name.toLowerCase().includes("nachhilfe");
      const merchant = isNachhilfeSheet
        ? `Nachhilfe: ${stripEmojis(merchantRaw) || "Unterricht"}`
        : stripEmojis(merchantRaw) ||
          stripEmojis(categoryRaw) ||
          `Excel-Buchung (${ws.name})`;
      const note = isNachhilfeSheet
        ? noteRaw.toLowerCase() === "nein"
          ? "Bezahlt: Nein (offen)"
          : "Bezahlt: Ja"
        : noteRaw;
      const categoryId = isNachhilfeSheet
        ? "cat_einnahmen_sonstige"
        : matchCategoryId(
            categoryRaw,
            allCategories,
            merchant,
            note,
            txType
          );
      const accountId = matchAccountId(
        accountRaw,
        allAccounts,
        defaultProvider
      );

      pendingRawInserts.push({
        id: rawId,
        entryKey,
        contentHash,
        occurrenceRank: rank,
        sourceApp: `excel:${ws.name}`,
        receivedAt: occurredAt,
        title: merchant.slice(0, 80),
        rawText: canonicalRow,
        importRunId,
        parserStatus: "parsed",
      });

      const txId = `tx_${crypto.randomUUID()}`;
      pendingTxInserts.push({
        id: txId,
        occurredAt,
        amountCents: parsedAmt.amountCents,
        currency: currencyRaw,
        type: txType,
        merchant: merchant.slice(0, 120),
        note: note.slice(0, 400),
        categoryId,
        accountId,
        status: "confirmed",
        isManual: false,
        manualOverrideFields: [],
        isRecurring: false,
        recurrenceIntervalValue: null,
        recurrenceIntervalUnit: null,
        isDemo: false,
      });

      pendingSourceInserts.push({
        id: `src_${crypto.randomUUID()}`,
        transactionId: txId,
        rawNotificationId: rawId,
        relation: "primary",
      });

      importedRows++;
    }
  }

  await flushBatches();

  await db
    .update(importRuns)
    .set({
      status: "success",
      finishedAt: new Date(),
      totalEntries: totalRows,
      newEntries: importedRows + reviewRows,
      createdTransactions: importedRows,
      reviewEntries: reviewRows,
      checkpoint: { processedSheets, skippedSummaryRows, skippedFiltered, maxMonth: normalizedMaxMonth },
    })
    .where(eq(importRuns.id, importRunId));

  return {
    importRunId,
    processedSheets,
    totalRows,
    importedRows,
    skippedDuplicates,
    skippedFiltered,
    skippedSummaryRows,
    reviewRows,
  };
}

async function findExcelTransactionIdsInRange(
  db: AppDatabase,
  month: string,
  scope: "month" | "from_month"
): Promise<{
  excelTxIds: string[];
  excelRawIds: string[];
  otherTransactionCount: number;
}> {
  const { startUtc, endUtc } = getBerlinMonthRange(month);
  const dateFilter =
    scope === "month"
      ? and(
          eq(transactions.isDemo, false),
          gte(transactions.occurredAt, startUtc),
          lt(transactions.occurredAt, endUtc)
        )
      : and(
          eq(transactions.isDemo, false),
          gte(transactions.occurredAt, startUtc)
        );

  const rangeTxs = await db
    .select({ id: transactions.id, note: transactions.note })
    .from(transactions)
    .where(dateFilter);

  if (rangeTxs.length === 0) {
    return { excelTxIds: [], excelRawIds: [], otherTransactionCount: 0 };
  }

  const rangeTxIds = rangeTxs.map((t) => t.id);

  // Find transactions linked to raw_notifications from excel:* sources
  const excelSources = await db
    .select({
      transactionId: transactionSources.transactionId,
      rawNotificationId: transactionSources.rawNotificationId,
    })
    .from(transactionSources)
    .innerJoin(
      rawNotifications,
      eq(transactionSources.rawNotificationId, rawNotifications.id)
    )
    .where(
      and(
        inArray(transactionSources.transactionId, rangeTxIds),
        like(rawNotifications.sourceApp, "excel:%")
      )
    );

  const excelTxIdSet = new Set<string>(excelSources.map((s) => s.transactionId));
  const excelRawIdSet = new Set<string>(
    excelSources.map((s) => s.rawNotificationId)
  );

  // Also include any transactions explicitly tagged with "Excel-Jahresimport" in note
  for (const tx of rangeTxs) {
    if (tx.note.startsWith("Excel-Jahresimport")) {
      excelTxIdSet.add(tx.id);
    }
  }

  const excelTxIds = Array.from(excelTxIdSet);
  const otherTransactionCount = rangeTxs.length - excelTxIds.length;

  return {
    excelTxIds,
    excelRawIds: Array.from(excelRawIdSet),
    otherTransactionCount,
  };
}

export async function previewExcelImportCleanup(
  db: AppDatabase,
  params: { month: string; scope: "month" | "from_month" }
): Promise<ExcelCleanupResult> {
  const { excelTxIds, otherTransactionCount } =
    await findExcelTransactionIdsInRange(db, params.month, params.scope);
  return {
    month: params.month,
    scope: params.scope,
    excelTransactionCount: excelTxIds.length,
    otherTransactionCount,
    deletedTransactions: 0,
    deletedRawNotifications: 0,
  };
}

export async function cleanupExcelImportTransactions(
  db: AppDatabase,
  params: { month: string; scope: "month" | "from_month" }
): Promise<ExcelCleanupResult> {
  const { excelTxIds, excelRawIds, otherTransactionCount } =
    await findExcelTransactionIdsInRange(db, params.month, params.scope);

  const CHUNK = 100;
  for (let i = 0; i < excelTxIds.length; i += CHUNK) {
    await db
      .delete(transactions)
      .where(inArray(transactions.id, excelTxIds.slice(i, i + CHUNK)));
  }

  for (let i = 0; i < excelRawIds.length; i += CHUNK) {
    await db
      .delete(rawNotifications)
      .where(inArray(rawNotifications.id, excelRawIds.slice(i, i + CHUNK)));
  }

  return {
    month: params.month,
    scope: params.scope,
    excelTransactionCount: excelTxIds.length,
    otherTransactionCount,
    deletedTransactions: excelTxIds.length,
    deletedRawNotifications: excelRawIds.length,
  };
}

/**
 * Generates a clean German Excel template (.xlsx) for importing historical annual data.
 */
export async function generateExcelTemplateBuffer(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Haushaltsbuch";
  wb.created = new Date();

  const sheet = wb.addWorksheet("Buchungen");
  sheet.columns = [
    { header: "Datum", key: "date", width: 14 },
    { header: "Typ", key: "type", width: 14 },
    { header: "Betrag", key: "amount", width: 14 },
    { header: "Währung", key: "currency", width: 10 },
    { header: "Händler", key: "merchant", width: 28 },
    { header: "Kategorie", key: "category", width: 24 },
    { header: "Konto", key: "account", width: 18 },
    { header: "Notiz", key: "note", width: 32 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };

  sheet.addRows([
    {
      date: "01.01.2026",
      type: "Einnahme",
      amount: 2800.0,
      currency: "EUR",
      merchant: "Gehalt",
      category: "Gehalt",
      account: "comdirect",
      note: "Monatsgehalt Januar",
    },
    {
      date: "03.01.2026",
      type: "Ausgabe",
      amount: -650.0,
      currency: "EUR",
      merchant: "Miete",
      category: "Wohnen & Fixkosten",
      account: "comdirect",
      note: "Warmmiete",
    },
    {
      date: "05.01.2026",
      type: "Ausgabe",
      amount: -48.9,
      currency: "EUR",
      merchant: "REWE Markt",
      category: "Lebensmittel",
      account: "N26",
      note: "Wocheneinkauf",
    },
    {
      date: "12.01.2026",
      type: "Erstattung",
      amount: 25.0,
      currency: "EUR",
      merchant: "Zalando Retoure",
      category: "Freizeit & Einkauf",
      account: "PayPal",
      note: "Teilerstattung",
    },
  ]);

  sheet.getColumn("amount").numFmt = "#,##0.00";

  const guide = wb.addWorksheet("Hinweise");
  guide.columns = [
    { header: "Feld", key: "field", width: 18 },
    { header: "Erlaubte Werte / Hinweise", key: "info", width: 72 },
  ];
  guide.getRow(1).font = { bold: true };
  guide.addRows([
    { field: "Datum", info: "TT.MM.JJJJ (z. B. 15.05.2026) oder echtes Excel-Datumsformat" },
    { field: "Typ", info: "Einnahme, Ausgabe, Erstattung, Sparen, Investition, Schuldentilgung oder Transfer (optional, wird sonst aus Vorzeichen abgeleitet)" },
    { field: "Betrag", info: "Zahl in Euro (z. B. -45,30 für Ausgabe, 2800 für Einnahme)" },
    { field: "Währung", info: "Standard EUR (optional, z. B. USD, GBP, CHF)" },
    { field: "Händler", info: "Name des Händlers oder Postens (z. B. REWE, Miete, Gehalt)" },
    {
      field: "Kategorie",
      info: "Wohnen, Versicherungen, Verträge, Abos, Lebensmittel, Auswärts essen & trinken, Haushalt & Hygiene, Technik, Kleidung, Urlaub & Reisen, Sport, Unterhaltung, Geschenke, Mobilität, Medizinisches, Werbungskosten, Bildung, Sonstiges, Sparen, Investitionen, Schuldentilgung, Gehalt, Nachhilfe, Verkäufe, Kapitalerträge, Bonusprogramme, Sonstige Einnahmen, Interner Transfer",
    },
    { field: "Konto", info: "N26, comdirect, Trade Republic, PayPal, Bargeld oder Sonstiges Konto" },
    { field: "Mehrfach-Import", info: "Der Import ist idempotent: Aktualisierte Dateien können erneut hochgeladen werden, ohne Duplikate zu erzeugen." },
  ]);

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}
