export interface ParsedMoney {
  amountCents: number; // always positive integer cents
  currency: string; // ISO 4217 e.g. EUR, USD, GBP, CHF
  sign: -1 | 0 | 1; // -1 explicit minus, +1 explicit plus, 0 unsigned
  rawMatch: string;
}

const CURRENCY_SYMBOL_MAP: Record<string, string> = {
  "€": "EUR",
  EUR: "EUR",
  EURO: "EUR",
  $: "USD",
  USD: "USD",
  "£": "GBP",
  GBP: "GBP",
  CHF: "CHF",
  PLN: "PLN",
  CZK: "CZK",
  SEK: "SEK",
  DKK: "DKK",
  NOK: "NOK",
  JPY: "JPY",
};

function normalizeCurrency(raw: string): string {
  const upper = raw.trim().toUpperCase();
  return CURRENCY_SYMBOL_MAP[raw.trim()] ?? CURRENCY_SYMBOL_MAP[upper] ?? upper;
}

/**
 * Converts a German or international numeric string (without currency) into exact integer cents.
 * Returns null if the string is malformed or ambiguous.
 */
export function parseNumberStringToCents(numStr: string): number | null {
  const cleaned = numStr.replace(/\s+/g, "").trim();
  if (!cleaned) return null;

  // German format with optional thousand dots and comma decimal: 1.234,56 or 45,30
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(cleaned) || /^\d+,\d{1,2}$/.test(cleaned)) {
    const [wholePart, fracPart] = cleaned.split(",");
    const whole = Number.parseInt(wholePart.replace(/\./g, ""), 10);
    const frac = Number.parseInt(fracPart.padEnd(2, "0"), 10);
    if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(frac)) return null;
    return whole * 100 + frac;
  }

  // International format with optional thousand commas and dot decimal: 1,234.56 or 45.30
  if (/^\d{1,3}(,\d{3})*\.\d{1,2}$/.test(cleaned) || /^\d+\.\d{1,2}$/.test(cleaned)) {
    const [wholePart, fracPart] = cleaned.split(".");
    const whole = Number.parseInt(wholePart.replace(/,/g, ""), 10);
    const frac = Number.parseInt(fracPart.padEnd(2, "0"), 10);
    if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(frac)) return null;
    return whole * 100 + frac;
  }

  // Integer with German thousand separators: 1.200 or 12.500
  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    const whole = Number.parseInt(cleaned.replace(/\./g, ""), 10);
    if (!Number.isSafeInteger(whole)) return null;
    return whole * 100;
  }

  // Plain integer: 120 or 5
  if (/^\d+$/.test(cleaned)) {
    const whole = Number.parseInt(cleaned, 10);
    if (!Number.isSafeInteger(whole)) return null;
    return whole * 100;
  }

  return null;
}

const AMOUNT_AFTER_CURRENCY_RE =
  /([+-])?\s*(€|\$|£|EURO|EUR|USD|GBP|CHF|PLN|CZK|SEK|DKK|NOK|JPY)\s*([+-])?\s*(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?![\d.,])/gi;

const AMOUNT_BEFORE_CURRENCY_RE =
  /([+-])?\s*(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(€|\$|£|EURO|EUR|USD|GBP|CHF|PLN|CZK|SEK|DKK|NOK|JPY)\b/gi;

// Special handling for symbol currencies directly after numbers (€, $, £ are non-word chars so \b fails)
const AMOUNT_BEFORE_SYMBOL_RE =
  /([+-])?\s*(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(€|\$|£)/g;

/**
 * Extracts all monetary amounts from a text without guessing.
 */
export function extractAllAmounts(text: string): ParsedMoney[] {
  const results: Array<{ index: number; end: number; value: ParsedMoney }> = [];

  const addMatch = (
    index: number,
    length: number,
    rawMatch: string,
    signRaw: string | undefined,
    numRaw: string,
    currRaw: string
  ) => {
    const cents = parseNumberStringToCents(numRaw);
    if (cents === null || cents <= 0) return;
    const end = index + length;
    // Prevent overlapping matches
    const overlaps = results.some((r) => index < r.end && end > r.index);
    if (overlaps) return;

    const sign: -1 | 0 | 1 =
      signRaw === "-" ? -1 : signRaw === "+" ? 1 : 0;

    results.push({
      index,
      end,
      value: {
        amountCents: cents,
        currency: normalizeCurrency(currRaw),
        sign,
        rawMatch: rawMatch.trim(),
      },
    });
  };

  for (const m of text.matchAll(AMOUNT_BEFORE_SYMBOL_RE)) {
    addMatch(m.index ?? 0, m[0].length, m[0], m[1], m[2], m[3]);
  }
  for (const m of text.matchAll(AMOUNT_BEFORE_CURRENCY_RE)) {
    addMatch(m.index ?? 0, m[0].length, m[0], m[1], m[2], m[3]);
  }
  for (const m of text.matchAll(AMOUNT_AFTER_CURRENCY_RE)) {
    const signRaw = m[1] || m[3];
    addMatch(m.index ?? 0, m[0].length, m[0], signRaw, m[4], m[2]);
  }

  results.sort((a, b) => a.index - b.index);
  return results.map((r) => r.value);
}

/**
 * Parses a single user-entered German/Euro amount string (e.g. "1.800,50" or "45,34 €") into integer cents.
 */
export function parseUserAmountToCents(input: string): number | null {
  const trimmed = input.replace(/[€$£]|EUR|USD|GBP|CHF/gi, "").trim();
  const unsigned = trimmed.replace(/^[+-]/, "").trim();
  return parseNumberStringToCents(unsigned);
}

export function formatCents(
  cents: number,
  currency = "EUR",
  options?: { showSign?: boolean }
): string {
  const value = cents / 100;
  const formatted = new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));

  if (cents < 0) return `−${formatted}`;
  if (options?.showSign && cents > 0) return `+${formatted}`;
  return formatted;
}
