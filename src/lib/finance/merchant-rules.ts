export type RecurrenceUnit = "days" | "weeks" | "months" | "years";

export interface MerchantRuleLike {
  id: string;
  matchPattern: string;
  normalizedMerchant: string | null;
  categoryId: string | null;
  accountId: string | null;
  isRecurring: boolean;
  recurrenceIntervalValue: number | null;
  recurrenceIntervalUnit: string | null;
}

/**
 * Finds the best matching merchant rule (longest case-insensitive substring match).
 */
export function findMatchingMerchantRule<T extends MerchantRuleLike>(
  rules: T[],
  merchant: string,
  extraText = ""
): T | null {
  const hay = `${merchant} ${extraText}`.toLowerCase();
  let best: T | null = null;
  for (const rule of rules) {
    const pat = rule.matchPattern.trim().toLowerCase();
    if (!pat) continue;
    if (hay.includes(pat)) {
      if (!best || pat.length > best.matchPattern.trim().length) {
        best = rule;
      }
    }
  }
  return best;
}

export function formatRecurrenceLabel(
  isRecurring: boolean,
  intervalValue: number | null | undefined,
  intervalUnit: string | null | undefined
): string {
  if (!isRecurring) return "Einmalig";
  const val = intervalValue && intervalValue > 0 ? intervalValue : 1;
  switch (intervalUnit) {
    case "days":
      return val === 1 ? "Täglich" : `Alle ${val} Tage`;
    case "weeks":
      return val === 1 ? "Wöchentlich" : `Alle ${val} Wochen`;
    case "months":
      return val === 1 ? "Monatlich" : `Alle ${val} Monate`;
    case "years":
      return val === 1 ? "Jährlich" : `Alle ${val} Jahre`;
    default:
      return "Wiederkehrend";
  }
}

export function monthlyEquivalentCents(
  amountCents: number,
  intervalValue: number | null | undefined,
  intervalUnit: string | null | undefined
): number {
  const val = intervalValue && intervalValue > 0 ? intervalValue : 1;
  switch (intervalUnit) {
    case "days":
      return Math.round((amountCents * 30.4375) / val);
    case "weeks":
      return Math.round((amountCents * 4.345) / val);
    case "months":
      return Math.round(amountCents / val);
    case "years":
      return Math.round(amountCents / (val * 12));
    default:
      return amountCents;
  }
}
