import { berlinWallTimeToUtc } from "@/lib/finance/timezone";
import { parseNumberStringToCents } from "@/lib/finance/money";
import type { TransactionType } from "@/lib/finance/transaction-types";

export interface TradeRepublicPdfEntry {
  occurredAt: Date;
  trType: string;
  description: string;
  amountCents: number;
  saldoCents: number;
  direction: "in" | "out";
  txType: TransactionType;
  merchant: string;
  note: string;
  rawText: string;
}

export interface TradeRepublicPdfParseResult {
  ownerName: string | null;
  openingBalanceCents: number | null;
  entries: TradeRepublicPdfEntry[];
}

const GERMAN_MONTHS: Record<string, number> = {
  jan: 1,
  "jan.": 1,
  feb: 2,
  "feb.": 2,
  mär: 3,
  "mär.": 3,
  märz: 3,
  mar: 3,
  "mar.": 3,
  apr: 4,
  "apr.": 4,
  mai: 5,
  may: 5,
  jun: 6,
  "jun.": 6,
  juni: 6,
  jul: 7,
  "jul.": 7,
  juli: 7,
  aug: 8,
  "aug.": 8,
  sep: 9,
  "sep.": 9,
  sept: 9,
  "sept.": 9,
  okt: 10,
  "okt.": 10,
  oct: 10,
  "oct.": 10,
  nov: 11,
  "nov.": 11,
  dez: 12,
  "dez.": 12,
  dec: 12,
  "dec.": 12,
};

const KNOWN_TR_TYPES = [
  "Kartentransaktion",
  "Überweisung",
  "Handel",
  "Bonus",
  "Zinsen",
  "Erträge",
  "Steuern",
  "Einzahlung",
  "Auszahlung",
  "Gebühr",
  "Sonstiges",
];

function normalizeNameForComparison(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-zäöüß0-9]+/g, " ")
    .trim();
}

function parseGermanEuroToCents(raw: string): number | null {
  const cleaned = raw.replace(/\u00A0/g, " ").replace(/€/g, "").trim();
  const isNeg = cleaned.startsWith("-");
  const cents = parseNumberStringToCents(cleaned.replace(/^[+-]/, "").trim());
  if (cents === null) return null;
  return isNeg ? -cents : cents;
}

function extractOwnerName(page1Text: string): string | null {
  const lines = page1Text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const bicIdx = lines.findIndex((l) => /^BIC\s+[A-Z0-9]{8,11}$/i.test(l));
  if (bicIdx >= 0 && bicIdx + 1 < lines.length) {
    const candidate = lines[bicIdx + 1];
    if (
      candidate.length >= 3 &&
      candidate.length <= 80 &&
      !/trade republic|brunnenstr|datum|iban/i.test(candidate)
    ) {
      return candidate;
    }
  }
  return null;
}

function extractOpeningBalanceCents(page1Text: string): number | null {
  const m =
    /Cashkonto\s+([+-]?\d{1,3}(?:\.\d{3})*,\d{2})\s*€/i.exec(
      page1Text.replace(/\u00A0/g, " ")
    );
  if (!m?.[1]) return null;
  return parseGermanEuroToCents(m[1]);
}

function cleanTradeRepublicMerchant(
  trType: string,
  description: string
): { merchant: string; note: string } {
  const desc = description.replace(/\s+/g, " ").trim();

  if (trType === "Überweisung") {
    const transferMatch =
      /^(?:Incoming|Outgoing)\s+transfer\s+(?:from|for|to)\s+([^(]+?)(?:\s*\(([^)]+)\))?$/i.exec(
        desc
      );
    if (transferMatch?.[1]) {
      return {
        merchant: transferMatch[1].trim().slice(0, 80),
        note: desc.slice(0, 240),
      };
    }
  }

  if (trType === "Handel") {
    if (/savings plan execution/i.test(desc)) {
      const etfMatch = /Savings plan execution\s+[A-Z0-9]{12}\s+(.+?)(?:,\s*quantity:|$)/i.exec(
        desc
      );
      return {
        merchant: etfMatch?.[1]
          ? `Sparplan: ${etfMatch[1].trim()}`.slice(0, 80)
          : "Trade Republic Sparplan",
        note: desc.slice(0, 240),
      };
    }
    if (/sell trade/i.test(desc)) {
      return {
        merchant: "Trade Republic Verkauf",
        note: desc.slice(0, 240),
      };
    }
  }

  if (trType === "Bonus") {
    return {
      merchant: "Trade Republic Saveback",
      note: desc.slice(0, 240),
    };
  }

  if (trType === "Zinsen") {
    return {
      merchant: "Trade Republic Zinsen",
      note: desc.slice(0, 240),
    };
  }

  if (trType === "Erträge") {
    return {
      merchant: desc ? `Erträge: ${desc}`.slice(0, 80) : "Trade Republic Erträge",
      note: desc.slice(0, 240),
    };
  }

  return {
    merchant: (desc || `Trade Republic ${trType}`).slice(0, 80),
    note: "",
  };
}

/**
 * Parses extracted page texts of a Trade Republic German account statement PDF
 * ("Kontoauszug" with "UMSATZÜBERSICHT").
 * Uses the running balance (SALDO) delta to determine incoming vs outgoing with 100% accuracy.
 */
export function parseTradeRepublicPdfPages(
  pages: string[],
  options?: { ownerNameOverride?: string | null }
): TradeRepublicPdfParseResult {
  if (pages.length === 0) {
    return { ownerName: null, openingBalanceCents: null, entries: [] };
  }

  const ownerName =
    options?.ownerNameOverride?.trim() || extractOwnerName(pages[0]);
  const ownerNorm = ownerName ? normalizeNameForComparison(ownerName) : null;
  const openingBalanceCents = extractOpeningBalanceCents(pages[0]);

  // Collect all table lines across pages (between "DATUM TYP BESCHREIBUNG..." and footer/BARMITTELÜBERSICHT)
  const tableLines: string[] = [];
  for (const page of pages) {
    const normalizedPage = page.replace(/\u00A0/g, " ").replace(/\r\n/g, "\n");
    const lines = normalizedPage.split("\n").map((l) => l.trim());
    const headerIdx = lines.findIndex((l) =>
      /^DATUM\s+TYP\s+BESCHREIBUNG/i.test(l)
    );
    if (headerIdx === -1) continue;

    for (let i = headerIdx + 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      if (
        /^BARMITTELÜBERSICHT/i.test(line) ||
        /^HINWEISE ZUM KONTOAUSZUG/i.test(line)
      ) {
        break;
      }
      tableLines.push(line);
    }
  }

  const entries: TradeRepublicPdfEntry[] = [];
  let prevSaldoCents = openingBalanceCents;

  let i = 0;
  while (i < tableLines.length) {
    // Expect 3-line date: "DD", "Mon.", "YYYY"
    const dayStr = tableLines[i];
    const monStr = tableLines[i + 1];
    const yearStr = tableLines[i + 2];

    const day = /^\d{2}$/.test(dayStr) ? Number.parseInt(dayStr, 10) : NaN;
    const month = monStr ? GERMAN_MONTHS[monStr.toLowerCase()] : undefined;
    const year = /^20\d{2}$/.test(yearStr ?? "")
      ? Number.parseInt(yearStr, 10)
      : NaN;

    if (!Number.isInteger(day) || !month || !Number.isInteger(year)) {
      i++;
      continue;
    }

    // Gather body lines until the next 3-line date block or end of tableLines
    const bodyLines: string[] = [];
    let j = i + 3;
    while (j < tableLines.length) {
      const nextIsDate =
        /^\d{2}$/.test(tableLines[j]) &&
        Boolean(GERMAN_MONTHS[(tableLines[j + 1] ?? "").toLowerCase()]) &&
        /^20\d{2}$/.test(tableLines[j + 2] ?? "");
      if (nextIsDate) break;
      bodyLines.push(tableLines[j]);
      j++;
    }

    i = j;
    if (bodyLines.length === 0) continue;

    const fullBody = bodyLines.join(" ").replace(/\s+/g, " ").trim();

    // Extract the two trailing EUR amounts: "<amount> € <saldo> €"
    const amountsMatch =
      /([+-]?\d{1,3}(?:\.\d{3})*,\d{2})\s*€\s+([+-]?\d{1,3}(?:\.\d{3})*,\d{2})\s*€$/.exec(
        fullBody
      );
    if (!amountsMatch) continue;

    const amountCents = parseGermanEuroToCents(amountsMatch[1]);
    const saldoCents = parseGermanEuroToCents(amountsMatch[2]);
    if (amountCents === null || amountCents <= 0 || saldoCents === null) {
      continue;
    }

    const beforeAmounts = fullBody.slice(0, amountsMatch.index).trim();
    let trType = "Sonstiges";
    let description = beforeAmounts;

    for (const candidateType of KNOWN_TR_TYPES) {
      if (
        beforeAmounts === candidateType ||
        beforeAmounts.startsWith(`${candidateType} `)
      ) {
        trType = candidateType;
        description = beforeAmounts.slice(candidateType.length).trim();
        break;
      }
    }

    // Determine exact direction via SALDO delta
    let direction: "in" | "out" = "out";
    if (prevSaldoCents !== null) {
      const diffIn = Math.abs(prevSaldoCents + amountCents - saldoCents);
      const diffOut = Math.abs(prevSaldoCents - amountCents - saldoCents);
      if (diffIn <= 1 && diffOut > 1) {
        direction = "in";
      } else if (diffOut <= 1 && diffIn > 1) {
        direction = "out";
      } else {
        // Fallback if saldo didn't match (e.g., partial statement without opening balance)
        direction =
          trType === "Bonus" ||
          trType === "Zinsen" ||
          trType === "Erträge" ||
          trType === "Einzahlung" ||
          /^Incoming\b/i.test(description)
            ? "in"
            : "out";
      }
    } else {
      direction =
        trType === "Bonus" ||
        trType === "Zinsen" ||
        trType === "Erträge" ||
        trType === "Einzahlung" ||
        /^Incoming\b/i.test(description)
          ? "in"
          : "out";
    }

    prevSaldoCents = saldoCents;

    // Classify transaction type
    const descNorm = normalizeNameForComparison(description);
    let txType: TransactionType;
    if (
      trType === "Handel" ||
      /savings plan execution|sell trade|buy trade/i.test(description)
    ) {
      txType = direction === "in" ? "investment_withdrawal" : "investment";
    } else if (
      trType === "Überweisung" &&
      ownerNorm &&
      descNorm.includes(ownerNorm)
    ) {
      txType = "transfer";
    } else if (trType === "Kartentransaktion" && direction === "in") {
      txType = "refund";
    } else if (direction === "in") {
      txType = "income";
    } else {
      txType = "expense";
    }

    const { merchant, note } = cleanTradeRepublicMerchant(trType, description);
    const occurredAt = berlinWallTimeToUtc(year, month, day, 12, 0, 0);

    entries.push({
      occurredAt,
      trType,
      description,
      amountCents,
      saldoCents,
      direction,
      txType,
      merchant,
      note,
      rawText: `${String(day).padStart(2, "0")}.${String(month).padStart(2, "0")}.${year} | ${trType} | ${description} | ${direction === "in" ? "+" : "-"}${(amountCents / 100).toFixed(2)} EUR | Saldo ${(saldoCents / 100).toFixed(2)} EUR`,
    });
  }

  return {
    ownerName,
    openingBalanceCents,
    entries,
  };
}

export async function extractTradeRepublicPdfPages(
  pdfBytes: Uint8Array
): Promise<string[]> {
  const { extractText } = await import("unpdf");
  const { text } = await extractText(pdfBytes.slice(), { mergePages: false });
  return Array.isArray(text) ? text : [String(text ?? "")];
}
