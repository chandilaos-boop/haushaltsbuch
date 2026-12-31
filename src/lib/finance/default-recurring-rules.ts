import type { RecurrenceUnit } from "./merchant-rules";
import type { TransactionType } from "./transaction-types";

export interface DefaultMerchantRuleSeed {
  matchPattern: string;
  normalizedMerchant: string | null;
  categoryId: string;
  accountId?: string | null;
  isRecurring: boolean;
  recurrenceIntervalValue: number | null;
  recurrenceIntervalUnit: RecurrenceUnit | null;
  /** Optional transaction type correction when applying rules to existing rows (e.g. KfW -> debt_repayment). */
  preferredType?: TransactionType;
  /** Optional expected default amount in cents if no individual booking has been recorded yet. */
  defaultAmountCents?: number;
  /** Optional inclusive end month (YYYY-MM), e.g. "2027-01" for a canceled contract. History stays intact. */
  activeUntilMonth?: string | null;
}

export const DEFAULT_RULES_VERSION = 11;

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

export const OBSOLETE_DEFAULT_RULE_PATTERNS: string[] = [
  "rundfunkbeitrag",
  "schuldentilgung",
  "apple.com/bill",
];

/**
 * Kuratierte Standard-Regeln für monatliche & jährliche Fixkosten, Abos, Verträge,
 * Versicherungen, Vermögensaufbau und bekannte lokale Händler inkl. Abfluss-Konto.
 */
export const DEFAULT_MERCHANT_RULES: DefaultMerchantRuleSeed[] = [
  // --- Fixkosten: Wohnen ---
  {
    matchPattern: "miete",
    normalizedMerchant: "Miete",
    categoryId: "cat_wohnen",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "nebenkosten",
    normalizedMerchant: "Nebenkosten",
    categoryId: "cat_wohnen",
    accountId: "acc_n26",
    isRecurring: false,
    recurrenceIntervalValue: null,
    recurrenceIntervalUnit: null,
  },

  // --- Fixkosten: Versicherungen ---
  {
    matchPattern: "debeka",
    normalizedMerchant: "Debeka Krankenversicherung",
    categoryId: "cat_versicherungen",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "krankenversicherung",
    normalizedMerchant: "Debeka Krankenversicherung",
    categoryId: "cat_versicherungen",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "kfz-haftpflicht",
    normalizedMerchant: "KFZ-Haftpflicht",
    categoryId: "cat_versicherungen",
    accountId: null, // noch zu klären (Todoist 15:00)
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "haftpflicht",
    normalizedMerchant: "Haftpflicht",
    categoryId: "cat_versicherungen",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "hausrat",
    normalizedMerchant: "Hausrat",
    categoryId: "cat_versicherungen",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "ace",
    normalizedMerchant: "ACE",
    categoryId: "cat_versicherungen",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "moinsure",
    normalizedMerchant: "hepster Fahrradschutzbrief",
    categoryId: "cat_versicherungen",
    accountId: "acc_trade_republic",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "hepster",
    normalizedMerchant: "hepster Fahrradschutzbrief",
    categoryId: "cat_versicherungen",
    accountId: "acc_trade_republic",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "fahrrad-schutzbrief",
    normalizedMerchant: "hepster Fahrradschutzbrief",
    categoryId: "cat_versicherungen",
    accountId: "acc_trade_republic",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "fahrradschutzbrief",
    normalizedMerchant: "hepster Fahrradschutzbrief",
    categoryId: "cat_versicherungen",
    accountId: "acc_trade_republic",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },

  // --- Fixkosten: Verträge ---
  {
    matchPattern: "freenet",
    normalizedMerchant: "freenet",
    categoryId: "cat_vertraege",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "handy",
    normalizedMerchant: "freenet",
    categoryId: "cat_vertraege",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "fit+fun",
    normalizedMerchant: "fit+fun",
    categoryId: "cat_vertraege",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
    activeUntilMonth: "2027-01",
  },

  // --- Sport (wiederkehrend) ---
  {
    matchPattern: "wellhub",
    normalizedMerchant: "Wellhub",
    categoryId: "cat_sport",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "hochschulsport",
    normalizedMerchant: "Hochschulsport Mitgliedschaft",
    categoryId: "cat_sport",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },

  // --- Fixkosten: Abos (monatlich) ---
  {
    matchPattern: "amazon prime",
    normalizedMerchant: "Amazon Prime",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "chatgpt",
    normalizedMerchant: "ChatGPT",
    categoryId: "cat_abos",
    accountId: "acc_trade_republic",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "openai",
    normalizedMerchant: "ChatGPT",
    categoryId: "cat_abos",
    accountId: "acc_trade_republic",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "claude",
    normalizedMerchant: "Claude",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "anthropic",
    normalizedMerchant: "Claude",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "cursor",
    normalizedMerchant: "Grokbot",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "anysphere",
    normalizedMerchant: "Grokbot",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "grokbot",
    normalizedMerchant: "Grokbot",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "wispr",
    normalizedMerchant: "WisprFlow",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "netlify",
    normalizedMerchant: "Netlify",
    categoryId: "cat_abos",
    accountId: "acc_comdirect",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "classroomscreen",
    normalizedMerchant: "Classroomscreen",
    categoryId: "cat_abos",
    accountId: null, // noch zu klären (Todoist 15:00)
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "icloud",
    normalizedMerchant: "iCloud",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "goodnotes",
    normalizedMerchant: "GoodNotes",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "youtube",
    normalizedMerchant: "YouTube Premium",
    categoryId: "cat_abos",
    accountId: "acc_paypal",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "audible",
    normalizedMerchant: "Audible",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "hphv",
    normalizedMerchant: "Mitgliedschaft HPhV",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "philologenverband",
    normalizedMerchant: "Mitgliedschaft HPhV",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "todoist",
    normalizedMerchant: "Todoist",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "1password",
    normalizedMerchant: "1Password",
    categoryId: "cat_abos",
    accountId: "acc_comdirect",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },

  // --- Fixkosten: Abos (jährlich) ---
  {
    matchPattern: "posteo",
    normalizedMerchant: "Posteo",
    categoryId: "cat_abos",
    accountId: "acc_paypal",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "stadtbibliothek",
    normalizedMerchant: "Stadtbibliothek",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "bahncard",
    normalizedMerchant: "BahnCard 25",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "apple developer",
    normalizedMerchant: "Apple Developer Account",
    categoryId: "cat_abos",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "dartson",
    normalizedMerchant: "DartsOn",
    categoryId: "cat_unterhaltung",
    accountId: "acc_trade_republic",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "dartapp",
    normalizedMerchant: "DartsOn",
    categoryId: "cat_unterhaltung",
    accountId: "acc_trade_republic",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "dart app",
    normalizedMerchant: "DartsOn",
    categoryId: "cat_unterhaltung",
    accountId: "acc_trade_republic",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },
  {
    matchPattern: "dart-app",
    normalizedMerchant: "DartsOn",
    categoryId: "cat_unterhaltung",
    accountId: "acc_trade_republic",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "years",
  },

  // --- Beendete / Nicht-Fixkosten ---
  {
    matchPattern: "elevenlabs",
    normalizedMerchant: "ElevenLabs",
    categoryId: "cat_abos",
    isRecurring: false,
    recurrenceIntervalValue: null,
    recurrenceIntervalUnit: null,
  },
  {
    matchPattern: "netflix",
    normalizedMerchant: "Netflix",
    categoryId: "cat_abos",
    isRecurring: false,
    recurrenceIntervalValue: null,
    recurrenceIntervalUnit: null,
  },
  {
    matchPattern: "haushalt & hygiene",
    normalizedMerchant: "Haushalt & Hygiene",
    categoryId: "cat_haushalt_hygiene",
    isRecurring: false,
    recurrenceIntervalValue: null,
    recurrenceIntervalUnit: null,
  },

  // --- Vermögensaufbau (monatlich, separat) ---
  {
    matchPattern: "kfw",
    normalizedMerchant: "KfW Studienkredit",
    categoryId: "cat_schuldentilgung",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
    preferredType: "debt_repayment",
    defaultAmountCents: 33986,
  },
  {
    matchPattern: "kreditanstalt fuer wiederaufbau",
    normalizedMerchant: "KfW Studienkredit",
    categoryId: "cat_schuldentilgung",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
    preferredType: "debt_repayment",
    defaultAmountCents: 33986,
  },
  {
    matchPattern: "kreditanstalt für wiederaufbau",
    normalizedMerchant: "KfW Studienkredit",
    categoryId: "cat_schuldentilgung",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
    preferredType: "debt_repayment",
    defaultAmountCents: 33986,
  },
  {
    matchPattern: "studierendenwerk",
    normalizedMerchant: "Studierendenwerk Darlehen",
    categoryId: "cat_schuldentilgung",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
    preferredType: "debt_repayment",
    defaultAmountCents: 14000,
  },
  {
    matchPattern: "sparplan",
    normalizedMerchant: "ETF-Sparplan",
    categoryId: "cat_investitionen",
    accountId: "acc_trade_republic",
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
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "hessisches competence center",
    normalizedMerchant: "Land Hessen",
    categoryId: "cat_gehalt",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
  },
  {
    matchPattern: "hessische lehrkräfteakademie",
    normalizedMerchant: "Land Hessen",
    categoryId: "cat_gehalt",
    accountId: "acc_n26",
    isRecurring: true,
    recurrenceIntervalValue: 1,
    recurrenceIntervalUnit: "months",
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
