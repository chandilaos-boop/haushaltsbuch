import type { RecurrenceUnit } from "./merchant-rules";
import type { TransactionType } from "./transaction-types";

export interface DefaultMerchantRuleSeed {
  matchPattern: string;
  normalizedMerchant: string | null;
  categoryId: string;
  isRecurring: boolean;
  recurrenceIntervalValue: number | null;
  recurrenceIntervalUnit: RecurrenceUnit | null;
  /** Optional transaction type correction when applying rules to existing rows (e.g. KfW -> debt_repayment). */
  preferredType?: TransactionType;
}

export const FIXED_COST_CATEGORY_IDS = [
  "cat_wohnen",
  "cat_versicherungen",
  "cat_vertraege",
  "cat_abos",
] as const;

export const FIXED_COST_CATEGORY_SET = new Set<string>(FIXED_COST_CATEGORY_IDS);

export function isFixedCostCategoryId(
  categoryId: string | null | undefined
): boolean {
  return Boolean(categoryId && FIXED_COST_CATEGORY_SET.has(categoryId));
}

/**
 * Kuratierte Standard-Regeln für monatliche Fixkosten, Abos, Verträge,
 * Versicherungen, Vermögensaufbau und bekannte lokale Händler.
 * Wird beim ersten Seed (leere merchant_rules) sowie per Sync-Button
 * auf der Fixkosten-Übersichtsseite bereitgestellt.
 */
export const DEFAULT_MERCHANT_RULES: DefaultMerchantRuleSeed[] = [
  // --- Fixkosten: Wohnen ---
  {
    matchPattern: "miete",
    normalizedMerchant: "Miete",
    categoryId: "cat_wohnen",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "rundfunkbeitrag",
    normalizedMerchant: "Rundfunkbeitrag",
    categoryId: "cat_wohnen",
    isRecurring: true,
    recurrenceIntervalValue: 3,
    recurrenceIntervalUnit: "months",
  },

  // --- Fixkosten: Versicherungen ---
  {
    matchPattern: "debeka",
    normalizedMerchant: "Debeka Krankenversicherung",
    categoryId: "cat_versicherungen",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "krankenversicherung",
    normalizedMerchant: "Krankenversicherung",
    categoryId: "cat_versicherungen",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "moinsure",
    normalizedMerchant: "MOINsure",
    categoryId: "cat_versicherungen",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },

  // --- Fixkosten: Verträge ---
  {
    matchPattern: "freenet",
    normalizedMerchant: "freenet",
    categoryId: "cat_vertraege",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "handy",
    normalizedMerchant: "Handy",
    categoryId: "cat_vertraege",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "wellhub",
    normalizedMerchant: "Wellhub",
    categoryId: "cat_vertraege",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "fit+fun",
    normalizedMerchant: "fit+fun",
    categoryId: "cat_vertraege",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "hochschulsport",
    normalizedMerchant: "Hochschulsport",
    categoryId: "cat_vertraege",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },

  // --- Fixkosten: Abos ---
  {
    matchPattern: "amazon prime",
    normalizedMerchant: "Amazon Prime",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "grokbot",
    normalizedMerchant: "Grokbot",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "chatgpt",
    normalizedMerchant: "ChatGPT",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "openai",
    normalizedMerchant: "ChatGPT",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "claude",
    normalizedMerchant: "Claude",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "anthropic",
    normalizedMerchant: "Claude",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "cursor",
    normalizedMerchant: "Cursor",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "anysphere",
    normalizedMerchant: "Cursor",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "wispr",
    normalizedMerchant: "WisprFlow",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "netlify",
    normalizedMerchant: "Netlify",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "classroomscreen",
    normalizedMerchant: "Classroomscreen",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "icloud",
    normalizedMerchant: "iCloud",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "goodnotes",
    normalizedMerchant: "GoodNotes",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "youtube",
    normalizedMerchant: "YouTube Premium",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "posteo",
    normalizedMerchant: "Posteo",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "audible",
    normalizedMerchant: "Audible",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "hphv",
    normalizedMerchant: "Mitgliedschaft HPhV",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "philologenverband",
    normalizedMerchant: "Mitgliedschaft HPhV",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "todoist",
    normalizedMerchant: "Todoist",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "1password",
    normalizedMerchant: "1Password",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "apple.com/bill",
    normalizedMerchant: "Apple.com/Bill",
    categoryId: "cat_abos",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },

  // --- Vermögensaufbau (monatlich) ---
  {
    matchPattern: "kfw",
    normalizedMerchant: "KfW Studienkredit",
    categoryId: "cat_schuldentilgung",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
    preferredType: "debt_repayment",
  },
  {
    matchPattern: "studierendenwerk",
    normalizedMerchant: "Studierendenwerk Darlehen",
    categoryId: "cat_schuldentilgung",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
    preferredType: "debt_repayment",
  },
  {
    matchPattern: "schuldentilgung",
    normalizedMerchant: "Schuldentilgung",
    categoryId: "cat_schuldentilgung",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
    preferredType: "debt_repayment",
  },
  {
    matchPattern: "sparplan",
    normalizedMerchant: "ETF-Sparplan",
    categoryId: "cat_investitionen",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
    preferredType: "investment",
  },

  // --- Einnahmen (monatlich) ---
  {
    matchPattern: "land hessen",
    normalizedMerchant: "Land Hessen",
    categoryId: "cat_gehalt",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "hessische lehrkräfteakademie",
    normalizedMerchant: "Land Hessen",
    categoryId: "cat_gehalt",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "saveback",
    normalizedMerchant: "Trade Republic Saveback",
    categoryId: "cat_bonusprogramme",
    isRecurring: false,
    recurrenceIntervalValue: null,
    recurrenceIntervalUnit: null,
  },
  {
    matchPattern: "trade republic zinsen",
    normalizedMerchant: "Trade Republic Zinsen",
    categoryId: "cat_kapitalertraege",
    isRecurring: false,
    recurrenceIntervalValue: null,
    recurrenceIntervalUnit: null,
  },

  // --- Bekannte variable Händler ---
  {
    matchPattern: "nah-kauf",
    normalizedMerchant: null,
    categoryId: "cat_lebensmittel",
    isRecurring: false,
    recurrenceIntervalValue: null,
    recurrenceIntervalUnit: null,
  },
  {
    matchPattern: "fatma bavli",
    normalizedMerchant: "Crunchy Kebab",
    categoryId: "cat_auswaerts",
    isRecurring: false,
    recurrenceIntervalValue: null,
    recurrenceIntervalUnit: null,
  },
  {
    matchPattern: "ulenspiegel",
    normalizedMerchant: "Ulenspiegel",
    categoryId: "cat_auswaerts",
    isRecurring: false,
    recurrenceIntervalValue: null,
    recurrenceIntervalUnit: null,
  },
  {
    matchPattern: "asia loop",
    normalizedMerchant: "Asia Loop",
    categoryId: "cat_auswaerts",
    isRecurring: false,
    recurrenceIntervalValue: null,
    recurrenceIntervalUnit: null,
  },
  {
    matchPattern: "nordhessen arena",
    normalizedMerchant: "Nordhessen Arena",
    categoryId: "cat_auswaerts",
    isRecurring: false,
    recurrenceIntervalValue: null,
    recurrenceIntervalUnit: null,
  },
];
