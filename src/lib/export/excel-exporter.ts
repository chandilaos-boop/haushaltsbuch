import ExcelJS from "exceljs";
import type { Account, Budget, Category, Transaction } from "@/db/schema";
import {
  formatBerlinDateTime,
  getBerlinMonthKey,
} from "@/lib/finance/timezone";

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mär",
  "Apr",
  "Mai",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Okt",
  "Nov",
  "Dez",
];

function centsToEur(cents: number): number {
  return Math.round(cents) / 100;
}

export async function generateExcelExportBuffer(params: {
  year: number;
  month?: string | null; // optional YYYY-MM filter for Einzelbuchungen
  transactions: Transaction[];
  categories: Category[];
  accounts: Account[];
  budgets: Budget[];
}): Promise<Buffer> {
  const { year, month, transactions, categories, accounts, budgets } = params;

  const wb = new ExcelJS.Workbook();
  wb.creator = "Haushaltsbuch";
  wb.created = new Date();

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const budgetMap = new Map(budgets.map((b) => [b.month, b.amountCents]));

  const yearPrefix = `${year}-`;
  const yearTxs = transactions.filter(
    (tx) =>
      getBerlinMonthKey(tx.occurredAt).startsWith(yearPrefix) &&
      tx.status === "confirmed" &&
      tx.currency.toUpperCase() === "EUR"
  );

  // =========================================================================
  // Blatt 1: Jahresübersicht (Monatsmatrix Jan–Dez + Gesamt mit Excel-Formeln)
  // =========================================================================
  const matrix = wb.addWorksheet(`Jahresübersicht ${year}`);
  matrix.views = [{ state: "frozen", xSplit: 1, ySplit: 1 }];

  matrix.columns = [
    { header: "Kategorie / Kennzahl", key: "label", width: 28 },
    ...MONTH_LABELS.map((m, idx) => ({
      header: `${m} ${year}`,
      key: `m${idx + 1}`,
      width: 13,
    })),
    { header: "Gesamt", key: "total", width: 15 },
  ];

  const headerRow = matrix.getRow(1);
  headerRow.font = { bold: true };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFE2E8F0" },
  };

  // Helper to aggregate EUR cents by (categoryId -> 12 months array)
  const incomeByCat = new Map<string, number[]>();
  const expenseByCat = new Map<string, number[]>();
  const savingMonths = new Array<number>(12).fill(0);
  const investmentMonths = new Array<number>(12).fill(0);
  const debtMonths = new Array<number>(12).fill(0);
  const transferMonths = new Array<number>(12).fill(0);

  for (const tx of yearTxs) {
    const mKey = getBerlinMonthKey(tx.occurredAt);
    const mIdx = Number.parseInt(mKey.slice(5, 7), 10) - 1;
    if (mIdx < 0 || mIdx > 11) continue;

    if (tx.type === "transfer") {
      transferMonths[mIdx] += tx.amountCents;
      continue;
    }
    if (tx.type === "saving") {
      savingMonths[mIdx] += tx.amountCents;
      continue;
    }
    if (tx.type === "saving_withdrawal") {
      savingMonths[mIdx] -= tx.amountCents;
      continue;
    }
    if (tx.type === "investment") {
      investmentMonths[mIdx] += tx.amountCents;
      continue;
    }
    if (tx.type === "investment_withdrawal") {
      investmentMonths[mIdx] -= tx.amountCents;
      continue;
    }
    if (tx.type === "debt_repayment") {
      debtMonths[mIdx] += tx.amountCents;
      continue;
    }

    const catKey = tx.categoryId ?? "__uncat__";
    if (tx.type === "income") {
      const arr = incomeByCat.get(catKey) ?? new Array<number>(12).fill(0);
      arr[mIdx] += tx.amountCents;
      incomeByCat.set(catKey, arr);
    } else if (tx.type === "expense" || tx.type === "refund") {
      const arr = expenseByCat.get(catKey) ?? new Array<number>(12).fill(0);
      arr[mIdx] += tx.type === "expense" ? tx.amountCents : -tx.amountCents;
      expenseByCat.set(catKey, arr);
    }
  }

  const colLetters = [
    "B",
    "C",
    "D",
    "E",
    "F",
    "G",
    "H",
    "I",
    "J",
    "K",
    "L",
    "M",
  ];

  const addSectionTitle = (title: string) => {
    const row = matrix.addRow([title]);
    row.font = { bold: true };
    row.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF1F5F9" },
    };
  };

  const addCategoryRow = (name: string, monthsCents: number[]) => {
    const r = matrix.addRow([name, ...monthsCents.map(centsToEur)]);
    const rowNum = r.number;
    r.getCell(14).value = {
      formula: `SUM(B${rowNum}:M${rowNum})`,
      result: centsToEur(monthsCents.reduce((a, b) => a + b, 0)),
    };
    for (let c = 2; c <= 14; c++) {
      r.getCell(c).numFmt = '#,##0.00 "€"';
    }
    return rowNum;
  };

  // --- Einnahmen ---
  addSectionTitle("EINNAHMEN");
  const incomeStartRow = matrix.rowCount + 1;
  const incomeCats = categories.filter(
    (c) => c.kind === "income" || incomeByCat.has(c.id)
  );
  for (const cat of incomeCats) {
    const arr = incomeByCat.get(cat.id);
    if (!arr || arr.every((v) => v === 0)) continue;
    addCategoryRow(cat.name, arr);
  }
  if (incomeByCat.has("__uncat__")) {
    addCategoryRow("Sonstige Einnahmen (unkategorisiert)", incomeByCat.get("__uncat__")!);
  }
  const incomeEndRow = matrix.rowCount;

  const totalIncomeRow = matrix.addRow(["Gesamte Einnahmen"]);
  const totalIncomeRowNum = totalIncomeRow.number;
  totalIncomeRow.font = { bold: true };
  for (let i = 0; i < 12; i++) {
    const col = colLetters[i];
    const sumCents = Array.from(incomeByCat.values()).reduce(
      (acc, arr) => acc + arr[i],
      0
    );
    totalIncomeRow.getCell(i + 2).value =
      incomeEndRow >= incomeStartRow
        ? {
            formula: `SUM(${col}${incomeStartRow}:${col}${incomeEndRow})`,
            result: centsToEur(sumCents),
          }
        : 0;
    totalIncomeRow.getCell(i + 2).numFmt = '#,##0.00 "€"';
  }
  totalIncomeRow.getCell(14).value = {
    formula: `SUM(B${totalIncomeRowNum}:M${totalIncomeRowNum})`,
    result: centsToEur(
      Array.from(incomeByCat.values()).reduce(
        (acc, arr) => acc + arr.reduce((a, b) => a + b, 0),
        0
      )
    ),
  };
  totalIncomeRow.getCell(14).numFmt = '#,##0.00 "€"';

  matrix.addRow([]);

  // --- Nettoausgaben ---
  addSectionTitle("NETTOAUSGABEN (abzgl. Erstattungen)");
  const expStartRow = matrix.rowCount + 1;
  const expenseCats = categories.filter(
    (c) => c.kind === "expense" || expenseByCat.has(c.id)
  );
  for (const cat of expenseCats) {
    const arr = expenseByCat.get(cat.id);
    if (!arr || arr.every((v) => v === 0)) continue;
    addCategoryRow(cat.name, arr);
  }
  if (expenseByCat.has("__uncat__")) {
    addCategoryRow("Unkategorisiert", expenseByCat.get("__uncat__")!);
  }
  const expEndRow = matrix.rowCount;

  const totalExpRow = matrix.addRow(["Gesamte Nettoausgaben"]);
  const totalExpRowNum = totalExpRow.number;
  totalExpRow.font = { bold: true };
  for (let i = 0; i < 12; i++) {
    const col = colLetters[i];
    const sumCents = Array.from(expenseByCat.values()).reduce(
      (acc, arr) => acc + arr[i],
      0
    );
    totalExpRow.getCell(i + 2).value =
      expEndRow >= expStartRow
        ? {
            formula: `SUM(${col}${expStartRow}:${col}${expEndRow})`,
            result: centsToEur(sumCents),
          }
        : 0;
    totalExpRow.getCell(i + 2).numFmt = '#,##0.00 "€"';
  }
  totalExpRow.getCell(14).value = {
    formula: `SUM(B${totalExpRowNum}:M${totalExpRowNum})`,
    result: centsToEur(
      Array.from(expenseByCat.values()).reduce(
        (acc, arr) => acc + arr.reduce((a, b) => a + b, 0),
        0
      )
    ),
  };
  totalExpRow.getCell(14).numFmt = '#,##0.00 "€"';

  matrix.addRow([]);

  // --- Bilanz & Budget ---
  addSectionTitle("BILANZ & BUDGET");
  const surplusRow = matrix.addRow(["Überschuss (Einnahmen - Ausgaben)"]);
  const surplusRowNum = surplusRow.number;
  surplusRow.font = { bold: true };
  for (let i = 0; i < 12; i++) {
    const col = colLetters[i];
    const inc = Array.from(incomeByCat.values()).reduce((a, arr) => a + arr[i], 0);
    const exp = Array.from(expenseByCat.values()).reduce((a, arr) => a + arr[i], 0);
    surplusRow.getCell(i + 2).value = {
      formula: `${col}${totalIncomeRowNum}-${col}${totalExpRowNum}`,
      result: centsToEur(inc - exp),
    };
    surplusRow.getCell(i + 2).numFmt = '#,##0.00 "€"';
  }
  surplusRow.getCell(14).value = {
    formula: `SUM(B${surplusRowNum}:M${surplusRowNum})`,
    result: centsToEur(
      Array.from(incomeByCat.values()).reduce((a, arr) => a + arr.reduce((x, y) => x + y, 0), 0) -
        Array.from(expenseByCat.values()).reduce((a, arr) => a + arr.reduce((x, y) => x + y, 0), 0)
    ),
  };
  surplusRow.getCell(14).numFmt = '#,##0.00 "€"';

  // Monatsbudget row
  const budgetRow = matrix.addRow(["Monatsbudget (konfiguriert)"]);
  const budgetRowNum = budgetRow.number;
  let totalBudgetCents = 0;
  for (let i = 0; i < 12; i++) {
    const mKey = `${year}-${String(i + 1).padStart(2, "0")}`;
    const b = budgetMap.get(mKey);
    if (b !== undefined) {
      budgetRow.getCell(i + 2).value = centsToEur(b);
      budgetRow.getCell(i + 2).numFmt = '#,##0.00 "€"';
      totalBudgetCents += b;
    }
  }
  budgetRow.getCell(14).value = {
    formula: `SUM(B${budgetRowNum}:M${budgetRowNum})`,
    result: centsToEur(totalBudgetCents),
  };
  budgetRow.getCell(14).numFmt = '#,##0.00 "€"';

  // Interne Transfers (informativ, nicht in Ausgaben)
  addCategoryRow("Interne Transfers (nicht in Summe)", transferMonths);

  matrix.addRow([]);

  // --- Vermögensaufbau (Sparrate & Sparquote) ---
  addSectionTitle("VERMÖGENSAUFBAU (nicht in Ausgaben)");
  const savingRowNum = addCategoryRow("Sparen (netto)", savingMonths);
  const investmentRowNum = addCategoryRow("Investitionen (netto)", investmentMonths);
  const debtRowNum = addCategoryRow("Schuldentilgung", debtMonths);

  const wealthRow = matrix.addRow(["Sparrate gesamt"]);
  const wealthRowNum = wealthRow.number;
  wealthRow.font = { bold: true };
  let totalWealthCents = 0;
  for (let i = 0; i < 12; i++) {
    const col = colLetters[i];
    const w = savingMonths[i] + investmentMonths[i] + debtMonths[i];
    totalWealthCents += w;
    wealthRow.getCell(i + 2).value = {
      formula: `${col}${savingRowNum}+${col}${investmentRowNum}+${col}${debtRowNum}`,
      result: centsToEur(w),
    };
    wealthRow.getCell(i + 2).numFmt = '#,##0.00 "€"';
  }
  wealthRow.getCell(14).value = {
    formula: `SUM(B${wealthRowNum}:M${wealthRowNum})`,
    result: centsToEur(totalWealthCents),
  };
  wealthRow.getCell(14).numFmt = '#,##0.00 "€"';

  // =========================================================================
  // Blatt 2: Einzelbuchungen (gefiltert nach Monat oder ganzes Jahr)
  // =========================================================================
  const detailSheetName = month ? `Buchungen ${month}` : `Einzelbuchungen ${year}`;
  const details = wb.addWorksheet(detailSheetName);
  details.views = [{ state: "frozen", ySplit: 1 }];
  details.columns = [
    { header: "Datum", key: "date", width: 18 },
    { header: "Monat", key: "month", width: 10 },
    { header: "Typ", key: "type", width: 13 },
    { header: "Betrag", key: "amount", width: 14 },
    { header: "Währung", key: "currency", width: 10 },
    { header: "Händler", key: "merchant", width: 30 },
    { header: "Kategorie", key: "category", width: 24 },
    { header: "Konto", key: "account", width: 18 },
    { header: "Status", key: "status", width: 14 },
    { header: "Notiz", key: "note", width: 32 },
  ];

  const dHeader = details.getRow(1);
  dHeader.font = { bold: true };
  dHeader.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFE2E8F0" },
  };

  const detailTxs = transactions.filter((tx) => {
    const mk = getBerlinMonthKey(tx.occurredAt);
    return month ? mk === month : mk.startsWith(yearPrefix);
  });

  const typeLabelMap: Record<string, string> = {
    income: "Einnahme",
    expense: "Ausgabe",
    refund: "Erstattung",
    saving: "Sparen",
    saving_withdrawal: "Spar-Entnahme",
    investment: "Investition",
    investment_withdrawal: "Depot-Entnahme",
    debt_repayment: "Schuldentilgung",
    transfer: "Transfer",
  };

  for (const tx of detailTxs) {
    const signedCents =
      tx.type === "expense" ||
      tx.type === "saving" ||
      tx.type === "investment" ||
      tx.type === "debt_repayment"
        ? -tx.amountCents
        : tx.amountCents;
    const row = details.addRow({
      date: formatBerlinDateTime(tx.occurredAt),
      month: getBerlinMonthKey(tx.occurredAt),
      type: typeLabelMap[tx.type] ?? tx.type,
      amount: centsToEur(signedCents),
      currency: tx.currency,
      merchant: tx.merchant,
      category: tx.categoryId ? (catMap.get(tx.categoryId)?.name ?? "") : "",
      account: tx.accountId ? (accMap.get(tx.accountId)?.name ?? "") : "",
      status: tx.status,
      note: tx.note,
    });
    row.getCell("amount").numFmt = '#,##0.00 "€"';
  }

  details.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, details.rowCount), column: 10 },
  };

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}
