export type RecurrenceUnit = "days" | "weeks" | "months" | "years";

export interface RecurrencePreset {
  id: string;
  label: string;
  value: number;
  unit: RecurrenceUnit;
}

export const RECURRENCE_PRESETS: RecurrencePreset[] = [
  { id: "monthly", label: "Monatlich", value: 1, unit: "months" },
  { id: "quarterly", label: "Vierteljährlich", value: 3, unit: "months" },
  { id: "semiannual", label: "Halbjährlich", value: 6, unit: "months" },
  { id: "yearly", label: "Jährlich", value: 1, unit: "years" },
];

export function matchRecurrencePresetId(
  value: number | null | undefined,
  unit: string | null | undefined
): string | "custom" {
  const v = value && value > 0 ? value : 1;
  const preset = RECURRENCE_PRESETS.find((p) => p.value === v && p.unit === unit);
  return preset ? preset.id : "custom";
}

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
      if (val === 1) return "Monatlich";
      if (val === 3) return "Vierteljährlich";
      if (val === 6) return "Halbjährlich";
      return `Alle ${val} Monate`;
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
