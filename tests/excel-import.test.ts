import { describe, it, expect, beforeEach, afterEach } from "vitest";
import ExcelJS from "exceljs";
import { createDatabase, type AppDatabase } from "@/db/client";
import { rawNotifications, transactions } from "@/db/schema";
import {
  generateExcelTemplateBuffer,
  importExcelWorkbook,
  inspectExcelWorkbook,
} from "@/lib/importer/excel-importer";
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
});
