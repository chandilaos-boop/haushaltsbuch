import type { AppDatabase } from "./client";
import { accounts, categories } from "./schema";

export const DEFAULT_ACCOUNTS = [
  { id: "acc_n26", name: "N26", provider: "n26", currency: "EUR" },
  { id: "acc_comdirect", name: "comdirect", provider: "comdirect", currency: "EUR" },
  {
    id: "acc_trade_republic",
    name: "Trade Republic",
    provider: "trade_republic",
    currency: "EUR",
  },
  { id: "acc_paypal", name: "PayPal", provider: "paypal", currency: "EUR" },
  { id: "acc_cash", name: "Bargeld", provider: "cash", currency: "EUR" },
  { id: "acc_other", name: "Sonstiges Konto", provider: "other", currency: "EUR" },
] as const;

// Note: bewusst ohne Emojis in Kategorienamen (Obsidian-Präferenz)
export const DEFAULT_CATEGORIES = [
  {
    id: "cat_lebensmittel",
    name: "Lebensmittel",
    kind: "expense",
    color: "#16a34a",
    isBudgetRelevant: true,
    sortOrder: 10,
  },
  {
    id: "cat_wohnen",
    name: "Wohnen & Fixkosten",
    kind: "expense",
    color: "#2563eb",
    isBudgetRelevant: true,
    sortOrder: 20,
  },
  {
    id: "cat_restaurant",
    name: "Restaurant & Café",
    kind: "expense",
    color: "#ea580c",
    isBudgetRelevant: true,
    sortOrder: 30,
  },
  {
    id: "cat_mobilitaet",
    name: "Mobilität",
    kind: "expense",
    color: "#0891b2",
    isBudgetRelevant: true,
    sortOrder: 40,
  },
  {
    id: "cat_gesundheit",
    name: "Gesundheit & Sport",
    kind: "expense",
    color: "#dc2626",
    isBudgetRelevant: true,
    sortOrder: 50,
  },
  {
    id: "cat_freizeit",
    name: "Freizeit & Einkauf",
    kind: "expense",
    color: "#9333ea",
    isBudgetRelevant: true,
    sortOrder: 60,
  },
  {
    id: "cat_abos",
    name: "Abos & Kommunikation",
    kind: "expense",
    color: "#4f46e5",
    isBudgetRelevant: true,
    sortOrder: 70,
  },
  {
    id: "cat_sparen",
    name: "Sparen & Investitionen",
    kind: "expense",
    color: "#0d9488",
    isBudgetRelevant: false,
    sortOrder: 80,
  },
  {
    id: "cat_sonstiges",
    name: "Sonstiges",
    kind: "expense",
    color: "#64748b",
    isBudgetRelevant: true,
    sortOrder: 90,
  },
  {
    id: "cat_gehalt",
    name: "Gehalt",
    kind: "income",
    color: "#15803d",
    isBudgetRelevant: false,
    sortOrder: 100,
  },
  {
    id: "cat_einnahmen_sonstige",
    name: "Sonstige Einnahmen",
    kind: "income",
    color: "#22c55e",
    isBudgetRelevant: false,
    sortOrder: 110,
  },
  {
    id: "cat_transfer",
    name: "Interner Transfer",
    kind: "transfer",
    color: "#94a3b8",
    isBudgetRelevant: false,
    sortOrder: 120,
  },
] as const;

export async function seedDefaults(db: AppDatabase): Promise<void> {
  for (const acc of DEFAULT_ACCOUNTS) {
    await db
      .insert(accounts)
      .values({
        id: acc.id,
        name: acc.name,
        provider: acc.provider,
        currency: acc.currency,
        isActive: true,
      })
      .onConflictDoNothing();
  }

  for (const cat of DEFAULT_CATEGORIES) {
    await db
      .insert(categories)
      .values({
        id: cat.id,
        name: cat.name,
        kind: cat.kind,
        color: cat.color,
        isBudgetRelevant: cat.isBudgetRelevant,
        sortOrder: cat.sortOrder,
      })
      .onConflictDoNothing();
  }
}
