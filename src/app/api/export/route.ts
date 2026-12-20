import { NextResponse } from "next/server";
import { and, desc, gte, lt } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  accounts,
  budgets,
  categories,
  rawNotifications,
  transactions,
} from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";
import {
  formatBerlinDateTime,
  getBerlinMonthRange,
  getCurrentBerlinMonthKey,
} from "@/lib/finance/timezone";
import { generateExcelExportBuffer } from "@/lib/export/excel-exporter";

function escapeCsvCell(value: string): string {
  if (/[;"\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export async function GET(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") || "csv";
  const month = searchParams.get("month");
  const yearParam = searchParams.get("year");

  const db = await getDb();

  if (format === "xlsx") {
    const year = yearParam
      ? Number.parseInt(yearParam, 10)
      : month
        ? Number.parseInt(month.slice(0, 4), 10)
        : Number.parseInt(getCurrentBerlinMonthKey().slice(0, 4), 10);

    if (!Number.isFinite(year) || year < 2000 || year > 2100) {
      return NextResponse.json(
        { error: "Ungültiges Jahr für den Excel-Export." },
        { status: 400 }
      );
    }

    const [allTxs, allCats, allAccs, allBudgets] = await Promise.all([
      db.select().from(transactions).orderBy(desc(transactions.occurredAt)),
      db.select().from(categories).orderBy(categories.sortOrder),
      db.select().from(accounts),
      db.select().from(budgets),
    ]);

    const buffer = await generateExcelExportBuffer({
      year,
      month: month || null,
      transactions: allTxs,
      categories: allCats,
      accounts: allAccs,
      budgets: allBudgets,
    });

    const filename = month
      ? `haushaltsbuch-${month}.xlsx`
      : `haushaltsbuch-${year}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (format === "json") {
    const [allTxs, allCats, allAccs, allBudgets, allRaws] = await Promise.all([
      db.select().from(transactions).orderBy(desc(transactions.occurredAt)),
      db.select().from(categories),
      db.select().from(accounts),
      db.select().from(budgets),
      db.select().from(rawNotifications).orderBy(desc(rawNotifications.receivedAt)),
    ]);

    return new NextResponse(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          accounts: allAccs,
          categories: allCats,
          budgets: allBudgets,
          transactions: allTxs,
          rawNotifications: allRaws,
        },
        null,
        2
      ),
      {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="haushaltsbuch-backup-${new Date().toISOString().slice(0, 10)}.json"`,
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const conditions = [];
  if (month) {
    try {
      const range = getBerlinMonthRange(month);
      conditions.push(gte(transactions.occurredAt, range.startUtc));
      conditions.push(lt(transactions.occurredAt, range.endUtc));
    } catch {
      return NextResponse.json(
        { error: "Ungültiger Monatsparameter." },
        { status: 400 }
      );
    }
  }

  const [txs, cats, accs] = await Promise.all([
    db
      .select()
      .from(transactions)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(transactions.occurredAt)),
    db.select().from(categories),
    db.select().from(accounts),
  ]);

  const catMap = new Map(cats.map((c) => [c.id, c.name]));
  const accMap = new Map(accs.map((a) => [a.id, a.name]));

  const header = [
    "Datum",
    "Typ",
    "Betrag",
    "Währung",
    "Händler",
    "Kategorie",
    "Konto",
    "Status",
    "Notiz",
    "Demo",
  ].join(";");

  const lines = txs.map((tx) => {
    const signedCents =
      tx.type === "expense" ? -tx.amountCents : tx.amountCents;
    const formattedAmount = (signedCents / 100).toFixed(2).replace(".", ",");
    return [
      escapeCsvCell(formatBerlinDateTime(tx.occurredAt)),
      escapeCsvCell(tx.type),
      escapeCsvCell(formattedAmount),
      escapeCsvCell(tx.currency),
      escapeCsvCell(tx.merchant),
      escapeCsvCell(tx.categoryId ? (catMap.get(tx.categoryId) ?? "") : ""),
      escapeCsvCell(tx.accountId ? (accMap.get(tx.accountId) ?? "") : ""),
      escapeCsvCell(tx.status),
      escapeCsvCell(tx.note),
      tx.isDemo ? "Ja" : "Nein",
    ].join(";");
  });

  const csv = "\uFEFF" + [header, ...lines].join("\r\n");
  const filename = month
    ? `haushaltsbuch-${month}.csv`
    : `haushaltsbuch-export.csv`;

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
