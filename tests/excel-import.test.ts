import { describe, it, expect, beforeEach, afterEach } from "vitest";
import ExcelJS from "exceljs";
import { createDatabase, type AppDatabase } from "@/db/client";
import { rawNotifications, transactions } from "@/db/schema";
import {
  cleanupExcelImportTransactions,
  generateExcelTemplateBuffer,
  importExcelWorkbook,
  inspectExcelWorkbook,
  previewExcelImportCleanup,
} from "@/lib/importer/excel-importer";
import {
  formatRecurrenceLabel,
  matchRecurrencePresetId,
} from "@/lib/finance/merchant-rules";
import { generateExcelExportBuffer } from "@/lib/export/excel-exporter";
import { accounts, budgets, categories } from "@/db/schema";

describe("Excel-Import (.xlsx) für Jahresdaten", () => {
  let db: AppDatabase;
  let close: () => Promise<void>;

  beforeEach(async () => {
    const instance = await createDatabase("pglite://memory");
    db = instance.db;
    close = instance.close;
  });

  afterEach(async () => {
    await close();
  });

  it("erzeugt eine gültige Vorlage, erkennt nur Buchungsblätter und importiert idempotent", async () => {
    const tplBuffer = await generateExcelTemplateBuffer();
    const inspection = await inspectExcelWorkbook(tplBuffer);

    expect(inspection.sheets).toHaveLength(2);
    expect(inspection.sheets[0]).toMatchObject({
      name: "Buchungen",
      detected: true,
      estimatedDataRows: 4,
    });
    expect(inspection.sheets[1]).toMatchObject({
      name: "Hinweise",
      detected: false,
    });

    const run1 = await importExcelWorkbook(db, { buffer: tplBuffer });
    expect(run1.processedSheets).toEqual(["Buchungen"]);
    expect(run1.importedRows).toBe(4);
    expect(run1.skippedDuplicates).toBe(0);
    expect(run1.reviewRows).toBe(0);

    const txs = await db.select().from(transactions);
    expect(txs).toHaveLength(4);
    expect(txs.find((t) => t.merchant === "Gehalt")).toMatchObject({
      amountCents: 280000,
      type: "income",
      categoryId: "cat_gehalt",
      accountId: "acc_comdirect",
    });
    expect(txs.find((t) => t.merchant === "Zalando Retoure")).toMatchObject({
      amountCents: 2500,
      type: "refund",
      accountId: "acc_paypal",
    });

    // Re-importing the exact same Excel workbook creates 0 duplicates
    const run2 = await importExcelWorkbook(db, { buffer: tplBuffer });
    expect(run2.importedRows).toBe(0);
    expect(run2.skippedDuplicates).toBe(4);
  });

  it("verarbeitet Mehrblatt-Mappen, Excel-Datumszellen, Emojis in Kategorien, Summenzeilen und Prüffälle", async () => {
    const wb = new ExcelJS.Workbook();

    // Sheet 1: Übersicht (no transaction table)
    const overview = wb.addWorksheet("Übersicht");
    overview.addRow(["Kategorie", "Budget"]);
    overview.addRow(["Lebensmittel", 400]);

    // Sheet 2: Einzeltransaktionen
    const data = wb.addWorksheet("Jahresdaten 2026");
    data.addRow(["Datum", "Betrag", "Händler", "Kategorie", "Konto"]);
    data.addRow([
      new Date(Date.UTC(2026, 4, 15)),
      -42.5,
      "EDEKA Center",
      "🛒 Lebensmittel",
      "N26",
    ]);
    data.addRow(["16.05.2026", "-18,90 €", "Bäcker", "Lebensmittel", "Bargeld"]);
    data.addRow(["Gesamt", -61.4, "", "", ""]);
    data.addRow(["kein-datum", "abc", "Kaputte Zeile", "", ""]);

    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const result = await importExcelWorkbook(db, { buffer: buf });

    expect(result.processedSheets).toEqual(["Jahresdaten 2026"]);
    expect(result.importedRows).toBe(2);
    expect(result.skippedSummaryRows).toBe(1);
    expect(result.reviewRows).toBe(1);

    const txs = await db.select().from(transactions);
    expect(txs).toHaveLength(2);
    expect(txs.find((t) => t.merchant === "EDEKA Center")).toMatchObject({
      amountCents: 4250,
      type: "expense",
      categoryId: "cat_lebensmittel",
      accountId: "acc_n26",
    });
    expect(txs.find((t) => t.merchant === "Bäcker")).toMatchObject({
      amountCents: 1890,
      type: "expense",
      accountId: "acc_cash",
    });

    const raws = await db.select().from(rawNotifications);
    expect(raws.filter((r) => r.parserStatus === "needs_review")).toHaveLength(1);
  });

  it("erzeugt einen Excel-Jahres- und Monatsexport mit Jahresübersicht-Matrix und Einzelbuchungen", async () => {
    const tplBuffer = await generateExcelTemplateBuffer();
    await importExcelWorkbook(db, { buffer: tplBuffer });

    const [allTxs, allCats, allAccs, allBudgets] = await Promise.all([
      db.select().from(transactions),
      db.select().from(categories),
      db.select().from(accounts),
      db.select().from(budgets),
    ]);

    const exportBuf = await generateExcelExportBuffer({
      year: 2026,
      transactions: allTxs,
      categories: allCats,
      accounts: allAccs,
      budgets: allBudgets,
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(exportBuf as unknown as ExcelJS.Buffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Jahresübersicht 2026",
      "Einzelbuchungen 2026",
    ]);

    const details = wb.getWorksheet("Einzelbuchungen 2026")!;
    expect(details.rowCount).toBe(5); // 1 Header + 4 Buchungen
  });

  it("filtert beim Excel-Import Monate nach maxMonth und räumt Excel-Doppelbuchungen gezielt auf ohne Kontobuchungen zu löschen", async () => {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Haushaltsbuch");
    sheet.addRow([
      "Posten",
      new Date(Date.UTC(2026, 10, 1)), // Nov 2026
      new Date(Date.UTC(2026, 11, 1)), // Dez 2026
      new Date(Date.UTC(2027, 0, 1)),  // Jan 2027
    ]);
    sheet.addRow(["Fixkosten"]);
    sheet.addRow(["Abos"]);
    sheet.addRow(["Claude", 22, 22, 22]);
    sheet.addRow(["Todoist", 7, 7, 7]);

    const buf = Buffer.from(await wb.xlsx.writeBuffer());

    // 1. Import with maxMonth = 2026-12 skips Jan 2027
    const res = await importExcelWorkbook(db, {
      buffer: buf,
      maxMonth: "2026-12",
    });
    expect(res.importedRows).toBe(4); // Nov + Dez (2 items each)
    expect(res.skippedFiltered).toBe(2); // Jan 2027 skipped

    // Add a real N26 bank transaction in December 2026
    await db.insert(transactions).values({
      id: "tx_n26_real",
      occurredAt: new Date("2026-12-15T12:00:00Z"),
      amountCents: 2200,
      currency: "EUR",
      type: "expense",
      merchant: "ANTHROPIC IRELAND",
      note: "N26 Abbuchung",
      categoryId: "cat_abos",
      accountId: "acc_n26",
      status: "confirmed",
      isManual: false,
      manualOverrideFields: [],
      isRecurring: true,
      recurrenceIntervalValue: 1,
      recurrenceIntervalUnit: "months",
      isDemo: false,
    });

    // 2. Preview cleanup for 2026-12
    const preview = await previewExcelImportCleanup(db, {
      month: "2026-12",
      scope: "month",
    });
    expect(preview.excelTransactionCount).toBe(2);
    expect(preview.otherTransactionCount).toBe(1);

    // 3. Execute cleanup for 2026-12
    const cleaned = await cleanupExcelImportTransactions(db, {
      month: "2026-12",
      scope: "month",
    });
    expect(cleaned.deletedTransactions).toBe(2);
    expect(cleaned.otherTransactionCount).toBe(1);

    // Verify Nov Excel transactions AND Dec N26 transaction remain untouched
    const remaining = await db.select().from(transactions);
    expect(remaining).toHaveLength(3);
    expect(remaining.some((t) => t.id === "tx_n26_real")).toBe(true);
    expect(
      remaining.filter((t) => t.occurredAt.toISOString().startsWith("2026-11"))
    ).toHaveLength(2);
  });

  it("formatiert Standard- und individuelle Abbuchungszyklen korrekt", () => {
    expect(formatRecurrenceLabel(true, 1, "months")).toBe("Monatlich");
    expect(formatRecurrenceLabel(true, 3, "months")).toBe("Vierteljährlich");
    expect(formatRecurrenceLabel(true, 6, "months")).toBe("Halbjährlich");
    expect(formatRecurrenceLabel(true, 1, "years")).toBe("Jährlich");
    expect(formatRecurrenceLabel(true, 2, "months")).toBe("Alle 2 Monate");
    expect(formatRecurrenceLabel(true, 14, "days")).toBe("Alle 14 Tage");
    expect(formatRecurrenceLabel(true, 2, "years")).toBe("Alle 2 Jahre");
    expect(matchRecurrencePresetId(3, "months")).toBe("quarterly");
    expect(matchRecurrencePresetId(2, "months")).toBe("custom");
  });
});
