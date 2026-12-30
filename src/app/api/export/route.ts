import { NextResponse } from "next/server";
import { and, desc, gte, lt, ne } from "drizzle-orm";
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
  berlinWallTimeToUtc,
  formatBerlinDateTime,
  getBerlinMonthRange,
  getCurrentBerlinMonthKey,
} from "@/lib/finance/timezone";
import { formatCents } from "@/lib/finance/money";
import { TRANSACTION_TYPE_LABELS } from "@/lib/finance/transaction-types";
import { generateExcelExportBuffer } from "@/lib/export/excel-exporter";

function escapeCsvCell(value: string): string {
  if (/[;"\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function resolveDateRange(params: {
  month: string | null;
  year: string | null;
  from: string | null;
  to: string | null;
}): { startUtc: Date; endUtc: Date; label: string; fileSlug: string } | null {
  if (params.from || params.to) {
    const fromStr = params.from || "2000-01-01";
    const toStr = params.to || "2099-12-31";
    const mFrom = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromStr);
    const mTo = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toStr);
    if (!mFrom || !mTo) {
      throw new Error("Ungültiger Zeitraum (erwartet YYYY-MM-DD).");
    }
    const startUtc = berlinWallTimeToUtc(
      Number(mFrom[1]),
      Number(mFrom[2]),
      Number(mFrom[3]),
      0,
      0,
      0
    );
    const endDate = new Date(
      Date.UTC(Number(mTo[1]), Number(mTo[2]) - 1, Number(mTo[3]) + 1)
    );
    const endUtc = berlinWallTimeToUtc(
      endDate.getUTCFullYear(),
      endDate.getUTCMonth() + 1,
      endDate.getUTCDate(),
      0,
      0,
      0
    );
    return {
      startUtc,
      endUtc,
      label: `${fromStr} bis ${toStr}`,
      fileSlug: `${fromStr}_bis_${toStr}`,
    };
  }

  if (params.month) {
    const range = getBerlinMonthRange(params.month);
    return {
      startUtc: range.startUtc,
      endUtc: range.endUtc,
      label: params.month,
      fileSlug: params.month,
    };
  }

  if (params.year) {
    const y = Number.parseInt(params.year, 10);
    if (!Number.isFinite(y) || y < 2000 || y > 2100) {
      throw new Error("Ungültiges Jahr.");
    }
    const start = getBerlinMonthRange(`${y}-01`);
    const end = getBerlinMonthRange(`${y}-12`);
    return {
      startUtc: start.startUtc,
      endUtc: end.endUtc,
      label: `Jahr ${y}`,
      fileSlug: `${y}`,
    };
  }

  return null;
}

export async function GET(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") || "csv";
  const month = searchParams.get("month");
  const yearParam = searchParams.get("year");
  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");

  let range: ReturnType<typeof resolveDateRange> = null;
  try {
    range = resolveDateRange({
      month,
      year: yearParam,
      from: fromParam,
      to: toParam,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Ungültiger Zeitraum." },
      { status: 400 }
    );
  }

  const db = await getDb();

  if (format === "xlsx") {
    const year = yearParam
      ? Number.parseInt(yearParam, 10)
      : month
        ? Number.parseInt(month.slice(0, 4), 10)
        : fromParam
          ? Number.parseInt(fromParam.slice(0, 4), 10)
          : Number.parseInt(getCurrentBerlinMonthKey().slice(0, 4), 10);

    if (!Number.isFinite(year) || year < 2000 || year > 2100) {
      return NextResponse.json(
        { error: "Ungültiges Jahr für den Excel-Export." },
        { status: 400 }
      );
    }

    const txConditions = [ne(transactions.status, "ignored")];
    if (fromParam || toParam) {
      if (range) {
        txConditions.push(gte(transactions.occurredAt, range.startUtc));
        txConditions.push(lt(transactions.occurredAt, range.endUtc));
      }
    }

    const [allTxs, allCats, allAccs, allBudgets] = await Promise.all([
      db
        .select()
        .from(transactions)
        .where(and(...txConditions))
        .orderBy(desc(transactions.occurredAt)),
      db.select().from(categories).orderBy(categories.sortOrder),
      db.select().from(accounts),
      db.select().from(budgets),
    ]);

    const buffer = await generateExcelExportBuffer({
      year,
      month: fromParam || toParam ? null : month || null,
      transactions: allTxs,
      categories: allCats,
      accounts: allAccs,
      budgets: allBudgets,
    });

    const filename = range
      ? `haushaltsbuch-${range.fileSlug}.xlsx`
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
      db
        .select()
        .from(rawNotifications)
        .orderBy(desc(rawNotifications.receivedAt)),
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

  const conditions = [ne(transactions.status, "ignored")];
  if (range) {
    conditions.push(gte(transactions.occurredAt, range.startUtc));
    conditions.push(lt(transactions.occurredAt, range.endUtc));
  }

  const [txs, cats, accs] = await Promise.all([
    db
      .select()
      .from(transactions)
      .where(and(...conditions))
      .orderBy(desc(transactions.occurredAt)),
    db.select().from(categories),
    db.select().from(accounts),
  ]);

  const catMap = new Map(cats.map((c) => [c.id, c.name]));
  const accMap = new Map(accs.map((a) => [a.id, a.name]));

  if (format === "print") {
    let incomeCents = 0;
    let expenseCents = 0;
    for (const tx of txs) {
      if (tx.currency.toUpperCase() !== "EUR" || tx.status !== "confirmed") continue;
      if (tx.type === "income") incomeCents += tx.amountCents;
      if (tx.type === "expense") expenseCents += tx.amountCents;
      if (tx.type === "refund") expenseCents -= tx.amountCents;
    }

    const rowsHtml = txs
      .map((tx) => {
        const isNeg =
          tx.type === "expense" ||
          tx.type === "saving" ||
          tx.type === "investment" ||
          tx.type === "debt_repayment";
        const signed = isNeg ? -tx.amountCents : tx.amountCents;
        const typeLabel =
          TRANSACTION_TYPE_LABELS[
            tx.type as keyof typeof TRANSACTION_TYPE_LABELS
          ] ?? tx.type;
        return `<tr>
          <td>${escapeHtml(formatBerlinDateTime(tx.occurredAt))}</td>
          <td>${escapeHtml(tx.merchant)}${tx.note ? `<div class="note">${escapeHtml(tx.note)}</div>` : ""}</td>
          <td>${escapeHtml(tx.categoryId ? (catMap.get(tx.categoryId) ?? "") : "Unkategorisiert")}</td>
          <td>${escapeHtml(tx.accountId ? (accMap.get(tx.accountId) ?? "") : "")}</td>
          <td>${escapeHtml(typeLabel)}</td>
          <td class="num ${tx.type === "transfer" ? "muted" : signed >= 0 ? "pos" : "neg"}">${escapeHtml(formatCents(signed, tx.currency, { showSign: tx.type !== "transfer" }))}</td>
        </tr>`;
      })
      .join("\n");

    const title = `Haushaltsbuch – Buchungen (${range?.label ?? "Alle"})`;
    const html = `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; margin: 24px; font-size: 12px; }
    h1 { font-size: 18px; margin: 0 0 4px; }
    .meta { color: #64748b; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
    .summary { display: flex; gap: 20px; margin-bottom: 16px; padding: 10px 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; }
    .summary div strong { display: block; font-size: 14px; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: left; vertical-align: top; }
    th { background: #f8fafc; font-weight: 600; color: #475569; font-size: 11px; }
    td.num, th.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .pos { color: #047857; font-weight: 600; }
    .neg { color: #0f172a; }
    .muted { color: #64748b; }
    .note { color: #64748b; font-size: 10px; margin-top: 2px; }
    .print-btn { padding: 6px 12px; background: #0f172a; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-size: 12px; }
    @media print { .print-btn { display: none; } body { margin: 8mm; } }
  </style>
</head>
<body>
  <div class="meta">
    <div>
      <h1>${escapeHtml(title)}</h1>
      <div>${txs.length} Buchungen · Exportiert am ${escapeHtml(formatBerlinDateTime(new Date()))}</div>
    </div>
    <button class="print-btn" onclick="window.print()">Als PDF drucken / speichern</button>
  </div>
  <div class="summary">
    <div><span>Einnahmen (EUR)</span><strong class="pos">${escapeHtml(formatCents(incomeCents))}</strong></div>
    <div><span>Nettoausgaben (EUR)</span><strong>${escapeHtml(formatCents(expenseCents))}</strong></div>
    <div><span>Überschuss (EUR)</span><strong class="${incomeCents - expenseCents >= 0 ? "pos" : ""}">${escapeHtml(formatCents(incomeCents - expenseCents, "EUR", { showSign: true }))}</strong></div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Datum</th>
        <th>Händler / Notiz</th>
        <th>Kategorie</th>
        <th>Konto</th>
        <th>Typ</th>
        <th class="num">Betrag</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <script>window.addEventListener("load", () => { setTimeout(() => window.print(), 250); });</script>
</body>
</html>`;

    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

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
  const filename = range
    ? `haushaltsbuch-${range.fileSlug}.csv`
    : `haushaltsbuch-export.csv`;

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
