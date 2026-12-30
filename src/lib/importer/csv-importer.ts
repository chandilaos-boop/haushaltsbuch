import crypto from "node:crypto";
import { and, eq, gte, lte } from "drizzle-orm";
import {
  getBerlinMonthKey,
  parseBerlinDateTime,
} from "@/lib/finance/timezone";
import type { TransactionType } from "@/lib/finance/transaction-types";
import { parseNumberStringToCents } from "@/lib/finance/money";
import { findMatchingMerchantRule } from "@/lib/finance/merchant-rules";
import { isFixedCostCategoryId } from "@/lib/finance/default-recurring-rules";
import {
  normalizeMerchantDisplayName,
  providerToAccountId,
  suggestCategoryId,
  type ProviderKind,
} from "@/lib/parser/notification-parser";
import type { AppDatabase } from "@/db/client";
import {
  importRuns,
  merchantRules,
  rawNotifications,
  transactions,
  transactionSources,
} from "@/db/schema";
import {
  extractTradeRepublicPdfPages,
  parseTradeRepublicPdfPages,
} from "./tr-pdf-parser";

export interface CsvImportResult {
  importRunId: string;
  detectedProvider: ProviderKind;
  totalRows: number;
  importedRows: number;
  linkedRows: number;
  skippedDuplicates: number;
  skippedFiltered: number;
  skippedIgnored: number;
  reviewRows: number;
}

interface NormalizedStatementRow {
  rawKeySource: string;
  sourceApp: string;
  accountProvider: ProviderKind;
  occurredAt: Date | null;
  amountCents: number | null;
  currency: string;
  type: TransactionType;
  txStatus: "confirmed" | "pending_card";
  merchant: string;
  note: string;
  rawText: string;
  isPaypalBankDebit: boolean;
  ignoredReason?: string;
  paypalFundingCents?: number;
}

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

export function decodeStatementBuffer(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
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

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-zäöüß0-9]/g, "");
}

function findColumnIndex(
  headers: string[],
  exactCandidates: string[],
  partialCandidates: string[] = []
): number {
  const lower = headers.map(normalizeHeader);
  for (const c of exactCandidates) {
    const idx = lower.findIndex((h) => h === c);
    if (idx !== -1) return idx;
  }
  for (const c of partialCandidates) {
    const idx = lower.findIndex((h) => h.includes(c));
    if (idx !== -1) return idx;
  }
  return -1;
}

function sha256(val: string): string {
  return crypto.createHash("sha256").update(val, "utf8").digest("hex");
}

function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-zäöüß0-9]+/g, " ")
    .trim();
}

function parseSignedAmount(raw: string): {
  amountCents: number | null;
  isNegative: boolean;
} {
  const trimmed = raw
    .replace(/\u00A0/g, " ")
    .replace(/[€$£]|EUR|USD|GBP|CHF/gi, "")
    .trim();
  const isNegative = trimmed.startsWith("-") || trimmed.endsWith("-");
  const unsigned = trimmed.replace(/[+-]/g, "").trim();
  const amountCents = parseNumberStringToCents(unsigned);
  return { amountCents, isNegative };
}

export function detectCsvProvider(
  csvContent: string,
  hint?: ProviderKind | "auto"
): ProviderKind {
  const sample = csvContent.slice(0, 2000).toLowerCase();
  if (
    sample.includes("transaktionscode") &&
    (sample.includes("auswirkung auf guthaben") ||
      sample.includes("brutto") ||
      sample.includes("absender e-mail"))
  ) {
    return "paypal";
  }
  if (
    sample.includes("umsätze girokonto") ||
    sample.includes("umsatze girokonto") ||
    (sample.includes("buchungstag") &&
      sample.includes("wertstellung") &&
      sample.includes("buchungstext"))
  ) {
    return "comdirect";
  }
  if (
    sample.includes("booking date") &&
    sample.includes("partner name") &&
    (sample.includes("amount (eur)") || sample.includes("partner iban"))
  ) {
    return "n26";
  }
  if (hint && hint !== "auto") return hint;
  return "other";
}

function parsePayPalCsv(
  lines: string[],
  ownerNorm: string | null
): NormalizedStatementRow[] {
  const delimiter = detectDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delimiter);

  const dateCol = findColumnIndex(headers, ["datum", "date"]);
  const timeCol = findColumnIndex(headers, ["uhrzeit", "time"]);
  const nameCol = findColumnIndex(headers, ["name"]);
  const typeCol = findColumnIndex(headers, ["typ", "type"]);
  const statusCol = findColumnIndex(headers, ["status"]);
  const currencyCol = findColumnIndex(headers, ["währung", "currency"]);
  const nettoCol = findColumnIndex(headers, ["netto", "net"]);
  const bruttoCol = findColumnIndex(headers, ["brutto", "gross"]);
  const txCodeCol = findColumnIndex(headers, [
    "transaktionscode",
    "transactionid",
  ]);
  const itemCol = findColumnIndex(headers, ["artikelbezeichnung", "itemtitle"]);
  const subjectCol = findColumnIndex(headers, ["betreff", "subject"]);
  const noteCol = findColumnIndex(headers, ["hinweis", "note"]);

  const rows: NormalizedStatementRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const rawLine = lines[i];
    const cols = splitCsvLine(rawLine, delimiter);
    const dateStr = dateCol >= 0 ? cols[dateCol] ?? "" : "";
    const timeStr = timeCol >= 0 ? cols[timeCol] ?? "" : "";
    const name = (nameCol >= 0 ? cols[nameCol] ?? "" : "").trim();
    const ppType = (typeCol >= 0 ? cols[typeCol] ?? "" : "").trim();
    const status = (statusCol >= 0 ? cols[statusCol] ?? "" : "").trim();
    const currency =
      (currencyCol >= 0 ? cols[currencyCol] ?? "" : "").toUpperCase() || "EUR";
    const amtRaw =
      (nettoCol >= 0 && cols[nettoCol] ? cols[nettoCol] : "") ||
      (bruttoCol >= 0 ? cols[bruttoCol] ?? "" : "");
    const txCode = txCodeCol >= 0 ? cols[txCodeCol] ?? "" : "";
    const note =
      (noteCol >= 0 && cols[noteCol] ? cols[noteCol] : "") ||
      (itemCol >= 0 && cols[itemCol] ? cols[itemCol] : "") ||
      (subjectCol >= 0 && cols[subjectCol] ? cols[subjectCol] : "") ||
      "";

    const occurredAt = parseBerlinDateTime(
      timeStr ? `${dateStr} ${timeStr}` : dateStr
    );
    const { amountCents, isNegative } = parseSignedAmount(amtRaw);
    const rawKeySource = txCode
      ? `csv|paypal|tx|${txCode}`
      : `csv|paypal|${rawLine}`;

    // Filter technical PayPal counter-entries
    if (/bankgutschrift auf paypal-konto/i.test(ppType)) {
      rows.push({
        rawKeySource,
        sourceApp: "csv:paypal",
        accountProvider: "paypal",
        occurredAt,
        amountCents,
        currency,
        type: "transfer",
        txStatus: "confirmed",
        merchant: "PayPal Bankgutschrift",
        note,
        rawText: rawLine,
        isPaypalBankDebit: false,
        ignoredReason: "PayPal Gegenbuchung (Bankgutschrift auf PayPal-Konto)",
        paypalFundingCents: amountCents ?? undefined,
      });
      continue;
    }

    if (
      /einbehaltung für offene autorisierung|rückbuchung allgemeiner einbehaltung|allgemeine gi-transaktion|offene e-börsen-transaktion/i.test(
        ppType
      )
    ) {
      rows.push({
        rawKeySource,
        sourceApp: "csv:paypal",
        accountProvider: "paypal",
        occurredAt,
        amountCents,
        currency,
        type: "transfer",
        txStatus: "confirmed",
        merchant: name || "PayPal",
        note: ppType,
        rawText: rawLine,
        isPaypalBankDebit: false,
        ignoredReason: `PayPal technische Buchung (${ppType})`,
      });
      continue;
    }

    if (/abbuchung auf bankkonto/i.test(ppType)) {
      rows.push({
        rawKeySource,
        sourceApp: "csv:paypal",
        accountProvider: "paypal",
        occurredAt,
        amountCents,
        currency,
        type: "transfer",
        txStatus: "confirmed",
        merchant: name || "PayPal Auszahlung",
        note: ppType,
        rawText: rawLine,
        isPaypalBankDebit: false,
      });
      continue;
    }

    let type: "income" | "expense" | "refund" | "transfer" = isNegative
      ? "expense"
      : "income";
    if (!isNegative && /rückzahlung|erstattung|refund/i.test(ppType)) {
      type = "refund";
    } else if (ownerNorm && name && normalizeName(name) === ownerNorm) {
      type = "transfer";
    }

    const txStatus: "confirmed" | "pending_card" = /ausstehend|pending/i.test(
      status
    )
      ? "pending_card"
      : "confirmed";

    rows.push({
      rawKeySource,
      sourceApp: "csv:paypal",
      accountProvider: "paypal",
      occurredAt,
      amountCents,
      currency,
      type,
      txStatus,
      merchant: (name || ppType || "PayPal Buchung").slice(0, 80),
      note: note.slice(0, 240),
      rawText: rawLine,
      isPaypalBankDebit: false,
    });
  }

  return rows;
}

function parseN26Csv(
  lines: string[],
  ownerNorm: string | null
): NormalizedStatementRow[] {
  const delimiter = detectDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delimiter);

  const bookingDateCol = findColumnIndex(headers, ["bookingdate", "datum"]);
  const valueDateCol = findColumnIndex(headers, ["valuedate", "wertstellung"]);
  const partnerCol = findColumnIndex(headers, ["partnername"], ["partner"]);
  const ibanCol = findColumnIndex(headers, ["partneriban"], ["iban"]);
  const typeCol = findColumnIndex(headers, ["type", "typ"]);
  const refCol = findColumnIndex(
    headers,
    ["paymentreference", "verwendungszweck"],
    ["reference"]
  );
  const amountCol = findColumnIndex(
    headers,
    ["amounteur", "betrageur"],
    ["amount", "betrag"]
  );

  // Detect account holder automatically when the same partner appears on BOTH Debit Transfer and Credit Transfer
  const debitTransferNames = new Set<string>();
  const creditTransferNames = new Set<string>();
  const parsedRawRows: string[][] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    parsedRawRows.push(cols);
    const partner = partnerCol >= 0 ? cols[partnerCol] ?? "" : "";
    const rowType = (typeCol >= 0 ? cols[typeCol] ?? "" : "").toLowerCase();
    const norm = normalizeName(partner);
    if (!norm) continue;
    if (rowType.includes("debit transfer")) debitTransferNames.add(norm);
    if (rowType.includes("credit transfer")) creditTransferNames.add(norm);
  }

  const detectedSelfNames = new Set<string>();
  if (ownerNorm) detectedSelfNames.add(ownerNorm);
  for (const name of debitTransferNames) {
    if (creditTransferNames.has(name)) {
      detectedSelfNames.add(name);
    }
  }

  const rows: NormalizedStatementRow[] = [];

  for (let idx = 0; idx < parsedRawRows.length; idx++) {
    const cols = parsedRawRows[idx];
    const rawLine = lines[idx + 1];
    const valueDateStr = valueDateCol >= 0 ? cols[valueDateCol] ?? "" : "";
    const bookingDateStr =
      bookingDateCol >= 0 ? cols[bookingDateCol] ?? "" : "";
    const partner = (partnerCol >= 0 ? cols[partnerCol] ?? "" : "").trim();
    const iban = (ibanCol >= 0 ? cols[ibanCol] ?? "" : "").trim();
    const rowType = (typeCol >= 0 ? cols[typeCol] ?? "" : "").trim();
    const ref = (refCol >= 0 ? cols[refCol] ?? "" : "").trim();
    const amountStr = amountCol >= 0 ? cols[amountCol] ?? "" : "";

    const occurredAt =
      parseBerlinDateTime(valueDateStr) ?? parseBerlinDateTime(bookingDateStr);
    const { amountCents, isNegative } = parseSignedAmount(amountStr);

    const partnerNorm = normalizeName(partner);
    const isTransferRow = /debit transfer|credit transfer/i.test(rowType);
    const isSelfTransfer =
      isTransferRow &&
      (detectedSelfNames.has(partnerNorm) ||
        /\bgesendet mit n26\b/i.test(ref));
    const isPaypalBankDebit =
      isNegative && /\bpaypal\b/i.test(`${partner} ${ref}`);

    const combined = `${partner} ${ref}`;
    let type: TransactionType = isNegative ? "expense" : "income";
    if (
      isNegative &&
      /\b(sparplan|savings\s+plan|etf[-\s]?kauf|wertpapierkauf)\b/i.test(combined)
    ) {
      type = "investment";
    } else if (
      isNegative &&
      /\b(kfw|studienkredit|schuldentilgung)\b/i.test(combined)
    ) {
      type = "debt_repayment";
    } else if (
      isSelfTransfer ||
      /\b(umbuchung|übertrag|tagesgeld|verrechnungskonto)\b/i.test(combined)
    ) {
      type = "transfer";
    } else if (
      !isNegative &&
      /\b(erstattung|rückzahlung|refund)\b/i.test(combined)
    ) {
      type = "refund";
    }

    const noteParts = [ref, iban ? `IBAN ${iban}` : ""].filter(Boolean);

    rows.push({
      rawKeySource: `csv|n26|${rawLine}`,
      sourceApp: "csv:n26",
      accountProvider: "n26",
      occurredAt,
      amountCents,
      currency: "EUR",
      type,
      txStatus: "confirmed",
      merchant: normalizeMerchantDisplayName(partner || ref || "N26 Buchung"),
      note: noteParts.join(" · ").slice(0, 240),
      rawText: rawLine,
      isPaypalBankDebit,
    });
  }

  return rows;
}

function extractComdirectDetails(
  vorgang: string,
  buchungstext: string,
  isOpen: boolean
): {
  merchant: string;
  note: string;
  counterpartyName: string | null;
  counterpartyRole: "sender" | "recipient" | null;
  embeddedDate: Date | null;
} {
  const text = buchungstext.replace(/\s+/g, " ").trim();
  let embeddedDate: Date | null = null;

  const isoTsMatch = /(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})/.exec(text);
  if (isoTsMatch?.[1]) {
    embeddedDate = parseBerlinDateTime(isoTsMatch[1]);
  }

  // Pending card authorizations ("offen")
  if (isOpen) {
    const btMatch = /Buchungstext:\s*(.+?)(?:\s+\d{4}-\d{2}-\d{2}T|$)/i.exec(
      text
    );
    const rawMerchant = (btMatch?.[1] ?? text)
      .replace(/\s+(?:DEU|USA|GBR|NLD|IRL|LUX|CHE|AUT)\b.*$/i, "")
      .trim();
    return {
      merchant: (rawMerchant || "comdirect Kartenverfügung").slice(0, 80),
      note: text.slice(0, 240),
      counterpartyName: null,
      counterpartyRole: null,
      embeddedDate,
    };
  }

  // "Empfänger: <Name>Kto/IBAN: ..." (comdirect often omits space before Kto/IBAN)
  const empfaengerMatch =
    /Empfänger:\s*(.+?)(?:\s*Kto\/IBAN:|\s*Buchungstext:|\s*BLZ\/BIC:|$)/i.exec(
      text
    );
  if (empfaengerMatch?.[1]) {
    const name = empfaengerMatch[1].trim();
    const btMatch = /Buchungstext:\s*(.+?)(?:\s+Ref\.|$)/i.exec(text);
    return {
      merchant: name.slice(0, 80),
      note: (btMatch?.[1]?.trim() || text).slice(0, 240),
      counterpartyName: name,
      counterpartyRole: "recipient",
      embeddedDate,
    };
  }

  // "Auftraggeber: <Name> Buchungstext: <Rest>"
  const auftraggeberMatch =
    /Auftraggeber:\s*(.+?)(?:\s+Buchungstext:|\s*Kto\/IBAN:|$)/i.exec(text);
  if (auftraggeberMatch?.[1]) {
    const name = auftraggeberMatch[1].trim();
    const btMatch = /Buchungstext:\s*(.+?)(?:\s+Ref\.|$)/i.exec(text);
    return {
      merchant: name.slice(0, 80),
      note: (btMatch?.[1]?.trim() || text).slice(0, 240),
      counterpartyName: name,
      counterpartyRole: "sender",
      embeddedDate,
    };
  }

  // Kartenverfügung without Auftraggeber: "Buchungstext: NETLIFY, NETLIFY.COM US Karte Nr. ..."
  const cardMatch =
    /Buchungstext:\s*(.+?)(?:\s+Karte\s+Nr\.|\s+Ref\.|$)/i.exec(text);
  if (cardMatch?.[1]) {
    const cardLabel = cardMatch[1].split(",")[0].trim();
    return {
      merchant: (cardLabel || vorgang || "comdirect Karte").slice(0, 80),
      note: cardMatch[1].trim().slice(0, 240),
      counterpartyName: null,
      counterpartyRole: null,
      embeddedDate,
    };
  }

  return {
    merchant: (vorgang || "comdirect Buchung").slice(0, 80),
    note: text.slice(0, 240),
    counterpartyName: null,
    counterpartyRole: null,
    embeddedDate,
  };
}

function parseComdirectCsv(
  lines: string[],
  ownerNorm: string | null
): NormalizedStatementRow[] {
  const headerIdx = lines.findIndex((l) => {
    const low = l.toLowerCase();
    return low.includes("buchungstag") && low.includes("umsatz");
  });
  if (headerIdx === -1) return [];

  const delimiter = detectDelimiter(lines[headerIdx]);
  const headers = splitCsvLine(lines[headerIdx], delimiter);

  const dateCol = findColumnIndex(headers, ["buchungstag"]);
  const valutaCol = findColumnIndex(headers, [], ["wertstellung", "valuta"]);
  const vorgangCol = findColumnIndex(headers, ["vorgang"]);
  const textCol = findColumnIndex(headers, ["buchungstext"]);
  const amountCol = findColumnIndex(headers, [], ["umsatz", "betrag"]);

  // First pass: collect rows & detect self-transfer names (appears as both Auftraggeber & Empfänger on Übertrag/Überweisung)
  const rawEntries: Array<{
    rawLine: string;
    dateStr: string;
    valutaStr: string;
    vorgang: string;
    buchungstext: string;
    amountStr: string;
    isOpen: boolean;
    details: ReturnType<typeof extractComdirectDetails>;
  }> = [];

  const transferSenders = new Set<string>();
  const transferRecipients = new Set<string>();

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const rawLine = lines[i];
    if (/^"?alter kontostand"?/i.test(rawLine.trim())) break;

    const cols = splitCsvLine(rawLine, delimiter);
    if (cols.length < 4) continue;

    const dateStr = (dateCol >= 0 ? cols[dateCol] ?? "" : "").trim();
    const valutaStr = (valutaCol >= 0 ? cols[valutaCol] ?? "" : "").trim();
    const vorgang = (vorgangCol >= 0 ? cols[vorgangCol] ?? "" : "").trim();
    const buchungstext = (textCol >= 0 ? cols[textCol] ?? "" : "").trim();
    const amountStr = (amountCol >= 0 ? cols[amountCol] ?? "" : "").trim();

    if (!dateStr || !amountStr) continue;

    const isOpen = /^offen$/i.test(dateStr);
    const details = extractComdirectDetails(vorgang, buchungstext, isOpen);

    if (/übertrag|überweisung/i.test(vorgang) && details.counterpartyName) {
      const norm = normalizeName(details.counterpartyName);
      if (details.counterpartyRole === "sender") transferSenders.add(norm);
      if (details.counterpartyRole === "recipient") transferRecipients.add(norm);
    }

    rawEntries.push({
      rawLine,
      dateStr,
      valutaStr,
      vorgang,
      buchungstext,
      amountStr,
      isOpen,
      details,
    });
  }

  const selfNames = new Set<string>();
  if (ownerNorm) selfNames.add(ownerNorm);
  for (const name of transferSenders) {
    if (transferRecipients.has(name)) selfNames.add(name);
  }

  const rows: NormalizedStatementRow[] = [];

  for (const item of rawEntries) {
    const { amountCents, isNegative } = parseSignedAmount(item.amountStr);
    const occurredAt = item.isOpen
      ? item.details.embeddedDate
      : parseBerlinDateTime(item.valutaStr) ??
        parseBerlinDateTime(item.dateStr);

    const combined = `${item.vorgang} ${item.buchungstext}`;
    const counterpartyNorm = item.details.counterpartyName
      ? normalizeName(item.details.counterpartyName)
      : "";

    const isPaypalTopUp =
      /\bpaypal\b/i.test(combined) && /\badd to balance\b/i.test(combined);
    const isPaypalBankDebit =
      isNegative && /\bpaypal\b/i.test(combined) && !isPaypalTopUp;

    const isSelfTransfer =
      (/übertrag|überweisung/i.test(item.vorgang) &&
        Boolean(counterpartyNorm) &&
        selfNames.has(counterpartyNorm)) ||
      /\bgesendet mit n26\b/i.test(item.buchungstext) ||
      isPaypalTopUp;

    let type: TransactionType = isNegative ? "expense" : "income";
    if (
      isNegative &&
      /\b(sparplan|savings\s+plan|etf[-\s]?kauf|wertpapierkauf)\b/i.test(combined)
    ) {
      type = "investment";
    } else if (
      isNegative &&
      /\b(kfw|studienkredit|schuldentilgung)\b/i.test(combined)
    ) {
      type = "debt_repayment";
    } else if (
      isSelfTransfer ||
      /\b(umbuchung|tagesgeld|verrechnungskonto)\b/i.test(combined)
    ) {
      type = "transfer";
    } else if (
      !isNegative &&
      /\b(erstattung|rückzahlung|refund)\b/i.test(combined)
    ) {
      type = "refund";
    }

    rows.push({
      rawKeySource: `csv|comdirect|${item.rawLine}`,
      sourceApp: "csv:comdirect",
      accountProvider: "comdirect",
      occurredAt,
      amountCents,
      currency: "EUR",
      type,
      txStatus: item.isOpen ? "pending_card" : "confirmed",
      merchant: normalizeMerchantDisplayName(item.details.merchant),
      note: item.details.note,
      rawText: item.rawLine,
      isPaypalBankDebit,
    });
  }

  return rows;
}

function parseGenericCsv(
  lines: string[],
  provider: ProviderKind
): NormalizedStatementRow[] {
  const delimiter = detectDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delimiter);

  const dateCol = findColumnIndex(
    headers,
    ["buchungstag", "datum", "date", "wertstellung", "valuta"],
    ["buchungstag", "datum", "wertstellung", "date", "valuta"]
  );
  const amountCol = findColumnIndex(
    headers,
    ["betrag", "umsatz", "amount", "summe", "netto", "brutto"],
    ["betrag", "umsatz", "amount", "summe"]
  );
  const currencyCol = findColumnIndex(
    headers,
    ["währung", "currency", "whrg"],
    ["währung", "currency", "whrg"]
  );
  const merchantCol = findColumnIndex(
    headers,
    ["empfänger", "zahlungsempfänger", "auftraggeber", "händler", "payee", "merchant", "name"],
    ["empfänger", "zahlungsempfänger", "auftraggeber", "händler", "payee", "merchant", "name"]
  );
  const purposeCol = findColumnIndex(
    headers,
    ["verwendungszweck", "buchungstext", "beschreibung", "reference", "note"],
    ["verwendungszweck", "buchungstext", "beschreibung", "reference", "note"]
  );

  const rows: NormalizedStatementRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const rawLine = lines[i];
    const cols = splitCsvLine(rawLine, delimiter);
    const dateStr = dateCol >= 0 ? cols[dateCol] ?? "" : "";
    const amountStr = amountCol >= 0 ? cols[amountCol] ?? "" : "";
    const currency =
      currencyCol >= 0 && cols[currencyCol]
        ? cols[currencyCol].toUpperCase()
        : "EUR";
    const merchantRaw =
      (merchantCol >= 0 ? cols[merchantCol] : "") ||
      (purposeCol >= 0 ? cols[purposeCol] : "") ||
      "CSV-Buchung";
    const purposeRaw = purposeCol >= 0 ? cols[purposeCol] ?? "" : "";

    const occurredAt = parseBerlinDateTime(dateStr);
    const { amountCents, isNegative } = parseSignedAmount(amountStr);
    const combinedText = `${merchantRaw} ${purposeRaw}`.toLowerCase();

    let type: TransactionType = isNegative ? "expense" : "income";
    if (
      isNegative &&
      /\b(sparplan|savings\s+plan|etf[-\s]?kauf|wertpapierkauf)\b/i.test(
        combinedText
      )
    ) {
      type = "investment";
    } else if (
      isNegative &&
      /\b(kfw|studienkredit|schuldentilgung)\b/i.test(combinedText)
    ) {
      type = "debt_repayment";
    } else if (
      /\b(umbuchung|übertrag|tagesgeld|verrechnungskonto)\b/i.test(combinedText)
    ) {
      type = "transfer";
    } else if (
      !isNegative &&
      /\b(erstattung|rückzahlung|refund)\b/i.test(combinedText)
    ) {
      type = "refund";
    }

    rows.push({
      rawKeySource: `csv|${provider}|${rawLine}`,
      sourceApp: `csv:${provider}`,
      accountProvider: provider,
      occurredAt,
      amountCents,
      currency,
      type,
      txStatus: "confirmed",
      merchant: normalizeMerchantDisplayName(merchantRaw),
      note: purposeRaw.slice(0, 240),
      rawText: rawLine,
      isPaypalBankDebit:
        provider !== "paypal" && isNegative && /\bpaypal\b/i.test(combinedText),
    });
  }

  return rows;
}

async function persistStatementRows(
  db: AppDatabase,
  params: {
    detectedProvider: ProviderKind;
    rows: NormalizedStatementRow[];
    monthFilter?: string | null;
    checkpoint?: Record<string, unknown>;
  }
): Promise<CsvImportResult> {
  const importRunId = `imp_${crypto.randomUUID()}`;
  const startedAt = new Date();
  const normalizedMonthFilter =
    params.monthFilter && /^\d{4}-\d{2}$/.test(params.monthFilter)
      ? params.monthFilter
      : null;

  await db.insert(importRuns).values({
    id: importRunId,
    sourceType: "csv_import",
    status: "running",
    startedAt,
    totalEntries: params.rows.length,
    checkpoint: {
      provider: params.detectedProvider,
      monthFilter: normalizedMonthFilter,
      ...(params.checkpoint ?? {}),
    },
  });

  if (params.rows.length === 0) {
    await db
      .update(importRuns)
      .set({
        status: "failed",
        finishedAt: new Date(),
        errorCount: 1,
        errorMessage: "Datei enthält keine verarbeitbaren Buchungszeilen",
      })
      .where(eq(importRuns.id, importRunId));
    return {
      importRunId,
      detectedProvider: params.detectedProvider,
      totalRows: 0,
      importedRows: 0,
      linkedRows: 0,
      skippedDuplicates: 0,
      skippedFiltered: 0,
      skippedIgnored: 0,
      reviewRows: 0,
    };
  }

  const allMerchantRules = await db.select().from(merchantRules);
  const occurrenceCounts = new Map<string, number>();
  // Track IDs of transactions created during THIS run so two identical legitimate
  // purchases on the same day (e.g. 2x 15 € Uni Kassel) don't collapse into one.
  const createdInThisRun = new Set<string>();
  const reconciledInThisRun = new Set<string>();

  let importedRows = 0;
  let linkedRows = 0;
  let skippedDuplicates = 0;
  let skippedFiltered = 0;
  let skippedIgnored = 0;
  let reviewRows = 0;

  for (const row of params.rows) {
    if (
      normalizedMonthFilter &&
      row.occurredAt &&
      getBerlinMonthKey(row.occurredAt) !== normalizedMonthFilter
    ) {
      skippedFiltered++;
      continue;
    }

    const contentHash = sha256(row.rawKeySource);
    const rank = (occurrenceCounts.get(contentHash) ?? 0) + 1;
    occurrenceCounts.set(contentHash, rank);
    const entryKey = sha256(`${contentHash}#${rank}`);

    const existingRaw = await db
      .select({ id: rawNotifications.id })
      .from(rawNotifications)
      .where(eq(rawNotifications.entryKey, entryKey))
      .limit(1);

    if (existingRaw.length > 0) {
      skippedDuplicates++;
      continue;
    }

    const rawId = `raw_${crypto.randomUUID()}`;

    // Store ignored technical rows (e.g. PayPal Bankgutschrift) in raw_notifications
    // so they are idempotent AND can be matched against bank-side partial PayPal debits.
    if (row.ignoredReason) {
      await db.insert(rawNotifications).values({
        id: rawId,
        entryKey,
        contentHash,
        occurrenceRank: rank,
        sourceApp: row.sourceApp,
        receivedAt: row.occurredAt ?? new Date(),
        title: row.merchant.slice(0, 80),
        rawText: row.rawText,
        importRunId,
        parserStatus: "ignored",
        parserReason: row.ignoredReason,
        parsedPayload: row.paypalFundingCents
          ? { paypalFundingCents: row.paypalFundingCents, currency: row.currency }
          : null,
      });
      skippedIgnored++;
      continue;
    }

    if (!row.occurredAt || !row.amountCents || row.amountCents <= 0) {
      await db.insert(rawNotifications).values({
        id: rawId,
        entryKey,
        contentHash,
        occurrenceRank: rank,
        sourceApp: row.sourceApp,
        receivedAt: row.occurredAt ?? new Date(),
        title: row.merchant.slice(0, 80),
        rawText: row.rawText,
        importRunId,
        parserStatus: "needs_review",
        parserReason: "Zeile hat ungültiges Datum oder ungültigen Betrag",
      });
      reviewRows++;
      continue;
    }

    await db.insert(rawNotifications).values({
      id: rawId,
      entryKey,
      contentHash,
      occurrenceRank: rank,
      sourceApp: row.sourceApp,
      receivedAt: row.occurredAt,
      title: row.merchant.slice(0, 80),
      rawText: row.rawText,
      importRunId,
      parserStatus: "parsed",
    });

    const accountId = providerToAccountId(row.accountProvider);

    // 1. PayPal <-> Bank debit deduplication
    if (row.isPaypalBankDebit && row.type === "expense") {
      const windowStart = new Date(row.occurredAt.getTime() - FIVE_DAYS_MS);
      const windowEnd = new Date(row.occurredAt.getTime() + FIVE_DAYS_MS);

      const paypalMatches = await db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.isDemo, false),
            eq(transactions.accountId, "acc_paypal"),
            eq(transactions.amountCents, row.amountCents),
            eq(transactions.currency, row.currency),
            eq(transactions.type, "expense"),
            gte(transactions.occurredAt, windowStart),
            lte(transactions.occurredAt, windowEnd)
          )
        )
        .limit(1);

      if (paypalMatches.length > 0) {
        await db
          .insert(transactionSources)
          .values({
            id: `src_${crypto.randomUUID()}`,
            transactionId: paypalMatches[0].id,
            rawNotificationId: rawId,
            relation: "linked_paypal_debit",
          })
          .onConflictDoNothing();
        linkedRows++;
        continue;
      }

      // Check for partial-balance PayPal funding counter-entry (e.g. -87 € paid with 83.46 € balance + 3.54 € bank debit)
      const fundingRaws = await db
        .select()
        .from(rawNotifications)
        .where(
          and(
            eq(rawNotifications.sourceApp, "csv:paypal"),
            eq(rawNotifications.parserStatus, "ignored"),
            gte(rawNotifications.receivedAt, windowStart),
            lte(rawNotifications.receivedAt, windowEnd)
          )
        );
      const matchingFunding = fundingRaws.find(
        (r) =>
          (r.parsedPayload as { paypalFundingCents?: number } | null)
            ?.paypalFundingCents === row.amountCents
      );
      if (matchingFunding) {
        await db
          .update(rawNotifications)
          .set({
            parserStatus: "ignored",
            parserReason:
              "Mit PayPal-Bankgutschrift (Teilzahlung aus Guthaben + Bank) abgeglichen",
          })
          .where(eq(rawNotifications.id, rawId));
        linkedRows++;
        continue;
      }

      // PayPal transactions are tracked via PayPal notifications/CSV; always ignore
      // bank-account debits from PayPal to avoid duplicates.
      await db
        .update(rawNotifications)
        .set({
          parserStatus: "ignored",
          parserReason:
            "PayPal-Abbuchung auf Bankkonto ignoriert (wird über PayPal erfasst)",
        })
        .where(eq(rawNotifications.id, rawId));
      skippedIgnored++;
      continue;
    }

    // Reverse case: PayPal statement imported after bank debit mentioning PayPal
    if (row.accountProvider === "paypal" && row.type === "expense") {
      const windowStart = new Date(row.occurredAt.getTime() - FIVE_DAYS_MS);
      const windowEnd = new Date(row.occurredAt.getTime() + FIVE_DAYS_MS);
      const candidates = await db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.isDemo, false),
            eq(transactions.amountCents, row.amountCents),
            eq(transactions.currency, row.currency),
            eq(transactions.type, "expense"),
            gte(transactions.occurredAt, windowStart),
            lte(transactions.occurredAt, windowEnd)
          )
        );

      const bankPaypalMatch = candidates.find(
        (tx) =>
          tx.accountId !== "acc_paypal" &&
          tx.merchant.toLowerCase().includes("paypal") &&
          !reconciledInThisRun.has(tx.id)
      );

      if (bankPaypalMatch) {
        const overrides = new Set(bankPaypalMatch.manualOverrideFields ?? []);
        const matchedRule = findMatchingMerchantRule(
          allMerchantRules,
          row.merchant,
          row.rawText
        );
        const finalMerchant =
          matchedRule?.normalizedMerchant?.trim() || row.merchant;
        const finalCategoryId =
          matchedRule?.categoryId ??
          suggestCategoryId(finalMerchant, row.note, row.type);

        const updates: Partial<typeof transactions.$inferInsert> = {
          updatedAt: new Date(),
        };
        if (!overrides.has("merchant") && finalMerchant) {
          updates.merchant = finalMerchant;
        }
        if (!overrides.has("categoryId") && finalCategoryId) {
          updates.categoryId = finalCategoryId;
        }
        await db
          .update(transactions)
          .set(updates)
          .where(eq(transactions.id, bankPaypalMatch.id));

        await db
          .insert(transactionSources)
          .values({
            id: `src_${crypto.randomUUID()}`,
            transactionId: bankPaypalMatch.id,
            rawNotificationId: rawId,
            relation: "linked_paypal_debit",
          })
          .onConflictDoNothing();
        reconciledInThisRun.add(bankPaypalMatch.id);
        linkedRows++;
        continue;
      }
    }

    // 2. Apply merchant rules
    const matchedRule = findMatchingMerchantRule(
      allMerchantRules,
      row.merchant,
      `${row.merchant} ${row.note} ${row.rawText}`
    );
    const finalMerchant = normalizeMerchantDisplayName(
      matchedRule?.normalizedMerchant?.trim() || row.merchant
    );
    const finalCategoryId =
      matchedRule?.categoryId ??
      suggestCategoryId(finalMerchant, row.note, row.type);
    const finalAccountId = matchedRule?.accountId ?? accountId;
    const finalType =
      row.type === "expense" && finalCategoryId === "cat_schuldentilgung"
        ? "debt_repayment"
        : (row.type === "expense" || row.type === "transfer") &&
            finalCategoryId === "cat_investitionen"
          ? "investment"
          : row.type === "expense" && finalCategoryId === "cat_sparen"
            ? "saving"
            : row.type;
    const isRecurring = matchedRule
      ? matchedRule.isRecurring
      : isFixedCostCategoryId(finalCategoryId);
    const recurrenceIntervalValue = isRecurring
      ? (matchedRule?.recurrenceIntervalValue ?? 1)
      : null;
    const recurrenceIntervalUnit = isRecurring
      ? (matchedRule?.recurrenceIntervalUnit ?? "months")
      : null;

    // 3. Reconcile against existing transactions (e.g. push notifications from ±3 days)
    const recStart = new Date(row.occurredAt.getTime() - THREE_DAYS_MS);
    const recEnd = new Date(row.occurredAt.getTime() + THREE_DAYS_MS);
    const existingCandidates = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.isDemo, false),
          eq(transactions.accountId, finalAccountId),
          eq(transactions.amountCents, row.amountCents),
          eq(transactions.currency, row.currency),
          eq(transactions.type, finalType),
          gte(transactions.occurredAt, recStart),
          lte(transactions.occurredAt, recEnd)
        )
      );

    const matchTarget = existingCandidates.find(
      (tx) => !createdInThisRun.has(tx.id) && !reconciledInThisRun.has(tx.id)
    );

    if (matchTarget) {
      // Upgrade pending_card -> confirmed when booked in statement
      const overrides = new Set(matchTarget.manualOverrideFields ?? []);
      if (
        matchTarget.status === "pending_card" &&
        row.txStatus === "confirmed" &&
        !overrides.has("status")
      ) {
        await db
          .update(transactions)
          .set({ status: "confirmed", updatedAt: new Date() })
          .where(eq(transactions.id, matchTarget.id));
      }

      await db
        .insert(transactionSources)
        .values({
          id: `src_${crypto.randomUUID()}`,
          transactionId: matchTarget.id,
          rawNotificationId: rawId,
          relation: "statement_reconciled",
        })
        .onConflictDoNothing();
      reconciledInThisRun.add(matchTarget.id);
      linkedRows++;
      continue;
    }

    // 4. Create new transaction
    const txId = `tx_${crypto.randomUUID()}`;
    await db.insert(transactions).values({
      id: txId,
      occurredAt: row.occurredAt,
      amountCents: row.amountCents,
      currency: row.currency,
      type: finalType,
      merchant: finalMerchant.slice(0, 80),
      note: row.note.slice(0, 240),
      categoryId: finalCategoryId,
      accountId: finalAccountId,
      status: row.txStatus,
      isManual: false,
      manualOverrideFields: [],
      isRecurring,
      recurrenceIntervalValue,
      recurrenceIntervalUnit,
      isDemo: false,
    });

    await db.insert(transactionSources).values({
      id: `src_${crypto.randomUUID()}`,
      transactionId: txId,
      rawNotificationId: rawId,
      relation: "primary",
    });

    createdInThisRun.add(txId);
    importedRows++;
  }

  await db
    .update(importRuns)
    .set({
      status: "success",
      finishedAt: new Date(),
      newEntries: importedRows + linkedRows + reviewRows,
      createdTransactions: importedRows,
      reviewEntries: reviewRows,
      ignoredEntries: skippedIgnored,
      checkpoint: {
        provider: params.detectedProvider,
        monthFilter: normalizedMonthFilter,
        rowCount: params.rows.length,
        linkedRows,
        skippedDuplicates,
        skippedFiltered,
        ...(params.checkpoint ?? {}),
      },
    })
    .where(eq(importRuns.id, importRunId));

  return {
    importRunId,
    detectedProvider: params.detectedProvider,
    totalRows: params.rows.length,
    importedRows,
    linkedRows,
    skippedDuplicates,
    skippedFiltered,
    skippedIgnored,
    reviewRows,
  };
}

/**
 * Imports a German or international bank statement CSV (N26, comdirect, PayPal, generic)
 * idempotently into raw_notifications + transactions.
 */
export async function importBankCsv(
  db: AppDatabase,
  params: {
    csvContent: string;
    accountProvider: ProviderKind | "auto";
    monthFilter?: string | null;
    ownerName?: string | null;
  }
): Promise<CsvImportResult> {
  const normalized = params.csvContent
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .trim();
  const lines = normalized.split("\n").filter((l) => l.trim().length > 0);
  const detectedProvider = detectCsvProvider(normalized, params.accountProvider);
  const ownerRaw =
    params.ownerName?.trim() || process.env.ACCOUNT_HOLDER_NAME?.trim() || null;
  const ownerNorm = ownerRaw ? normalizeName(ownerRaw) : null;

  let rows: NormalizedStatementRow[] = [];
  if (lines.length >= 2) {
    if (detectedProvider === "paypal") {
      rows = parsePayPalCsv(lines, ownerNorm);
    } else if (detectedProvider === "comdirect") {
      rows = parseComdirectCsv(lines, ownerNorm);
    } else if (detectedProvider === "n26") {
      rows = parseN26Csv(lines, ownerNorm);
    }
    if (rows.length === 0) {
      rows = parseGenericCsv(lines, detectedProvider);
    }
  }

  return persistStatementRows(db, {
    detectedProvider,
    rows,
    monthFilter: params.monthFilter,
    checkpoint: { format: "csv" },
  });
}

/**
 * Imports a Trade Republic German statement PDF idempotently into raw_notifications + transactions.
 */
export async function importTradeRepublicPdf(
  db: AppDatabase,
  params: {
    pdfBytes: Uint8Array;
    monthFilter?: string | null;
    ownerName?: string | null;
  }
): Promise<CsvImportResult> {
  const pages = await extractTradeRepublicPdfPages(params.pdfBytes);
  const parsed = parseTradeRepublicPdfPages(pages, {
    ownerNameOverride:
      params.ownerName?.trim() || process.env.ACCOUNT_HOLDER_NAME?.trim() || null,
  });

  const rows: NormalizedStatementRow[] = parsed.entries.map((e) => ({
    rawKeySource: `pdf|trade_republic|${e.rawText}`,
    sourceApp: "pdf:trade_republic",
    accountProvider: "trade_republic",
    occurredAt: e.occurredAt,
    amountCents: e.amountCents,
    currency: "EUR",
    type: e.txType,
    txStatus: "confirmed",
    merchant: e.merchant,
    note: e.note,
    rawText: e.rawText,
    isPaypalBankDebit: false,
  }));

  return persistStatementRows(db, {
    detectedProvider: "trade_republic",
    rows,
    monthFilter: params.monthFilter,
    checkpoint: {
      format: "pdf",
      pages: pages.length,
    },
  });
}
