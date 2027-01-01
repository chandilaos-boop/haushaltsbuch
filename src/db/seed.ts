import { and, eq } from "drizzle-orm";
import type { AppDatabase } from "./client";
import {
  accounts,
  categories,
  merchantRules,
  netWorthSnapshots,
  transactions,
} from "./schema";
import { HISTORICAL_NET_WORTH_SNAPSHOTS } from "@/lib/finance/net-worth-history";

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

// Bewusst ohne Emojis in Kategorienamen (Obsidian-Präferenz).
// Fixkosten + Variable Ausgaben zählen vollständig ins Monatsbudget (isBudgetRelevant: true).
// Vermögensaufbau (Sparen, Investitionen, Schuldentilgung) zählt in die Sparrate, nicht als Ausgabe.
export const DEFAULT_CATEGORIES = [
  // --- Fixkosten ---
  {
    id: "cat_wohnen",
    name: "Wohnen",
    kind: "expense",
    color: "#2563eb",
    isBudgetRelevant: true,
    sortOrder: 10,
  },
  {
    id: "cat_versicherungen",
    name: "Versicherungen",
    kind: "expense",
    color: "#1d4ed8",
    isBudgetRelevant: true,
    sortOrder: 15,
  },
  {
    id: "cat_vertraege",
    name: "Verträge",
    kind: "expense",
    color: "#4338ca",
    isBudgetRelevant: true,
    sortOrder: 20,
  },
  {
    id: "cat_abos",
    name: "Abos",
    kind: "expense",
    color: "#4f46e5",
    isBudgetRelevant: true,
    sortOrder: 25,
  },

  // --- Variable Ausgaben ---
  {
    id: "cat_lebensmittel",
    name: "Lebensmittel",
    kind: "expense",
    color: "#16a34a",
    isBudgetRelevant: true,
    sortOrder: 30,
  },
  {
    id: "cat_auswaerts",
    name: "Auswärts essen & trinken",
    kind: "expense",
    color: "#ea580c",
    isBudgetRelevant: true,
    sortOrder: 35,
  },
  {
    id: "cat_haushalt_hygiene",
    name: "Haushalt & Hygiene",
    kind: "expense",
    color: "#0284c7",
    isBudgetRelevant: true,
    sortOrder: 40,
  },
  {
    id: "cat_technik",
    name: "Technik",
    kind: "expense",
    color: "#334155",
    isBudgetRelevant: true,
    sortOrder: 45,
  },
  {
    id: "cat_kleidung",
    name: "Kleidung",
    kind: "expense",
    color: "#db2777",
    isBudgetRelevant: true,
    sortOrder: 50,
  },
  {
    id: "cat_urlaub_reisen",
    name: "Urlaub & Reisen",
    kind: "expense",
    color: "#0d9488",
    isBudgetRelevant: true,
    sortOrder: 55,
  },
  {
    id: "cat_sport",
    name: "Sport",
    kind: "expense",
    color: "#dc2626",
    isBudgetRelevant: true,
    sortOrder: 60,
  },
  {
    id: "cat_unterhaltung",
    name: "Unterhaltung",
    kind: "expense",
    color: "#9333ea",
    isBudgetRelevant: true,
    sortOrder: 65,
  },
  {
    id: "cat_geschenke",
    name: "Geschenke",
    kind: "expense",
    color: "#e11d48",
    isBudgetRelevant: true,
    sortOrder: 70,
  },
  {
    id: "cat_mobilitaet",
    name: "Mobilität",
    kind: "expense",
    color: "#0891b2",
    isBudgetRelevant: true,
    sortOrder: 75,
  },
  {
    id: "cat_medizinisches",
    name: "Medizinisches",
    kind: "expense",
    color: "#ef4444",
    isBudgetRelevant: true,
    sortOrder: 80,
  },
  {
    id: "cat_werbungskosten",
    name: "Werbungskosten",
    kind: "expense",
    color: "#b45309",
    isBudgetRelevant: true,
    sortOrder: 85,
  },
  {
    id: "cat_bildung",
    name: "Bildung",
    kind: "expense",
    color: "#7c3aed",
    isBudgetRelevant: true,
    sortOrder: 90,
  },
  {
    id: "cat_sonstiges",
    name: "Sonstiges",
    kind: "expense",
    color: "#64748b",
    isBudgetRelevant: true,
    sortOrder: 95,
  },

  // --- Vermögensaufbau (zählt in Sparrate, nicht in Ausgaben/Budget) ---
  {
    id: "cat_sparen",
    name: "Sparen",
    kind: "saving",
    color: "#0f766e",
    isBudgetRelevant: false,
    sortOrder: 100,
  },
  {
    id: "cat_investitionen",
    name: "Investitionen",
    kind: "investment",
    color: "#059669",
    isBudgetRelevant: false,
    sortOrder: 105,
  },
  {
    id: "cat_schuldentilgung",
    name: "Schuldentilgung",
    kind: "debt_repayment",
    color: "#0369a1",
    isBudgetRelevant: false,
    sortOrder: 110,
  },

  // --- Einnahmen ---
  {
    id: "cat_gehalt",
    name: "Gehalt",
    kind: "income",
    color: "#15803d",
    isBudgetRelevant: false,
    sortOrder: 120,
  },
  {
    id: "cat_nachhilfe",
    name: "Nachhilfe",
    kind: "income",
    color: "#16a34a",
    isBudgetRelevant: false,
    sortOrder: 125,
  },
  {
    id: "cat_verkaeufe",
    name: "Verkäufe",
    kind: "income",
    color: "#10b981",
    isBudgetRelevant: false,
    sortOrder: 126,
  },
  {
    id: "cat_kapitalertraege",
    name: "Kapitalerträge",
    kind: "income",
    color: "#14b8a6",
    isBudgetRelevant: false,
    sortOrder: 127,
  },
  {
    id: "cat_bonusprogramme",
    name: "Bonusprogramme",
    kind: "income",
    color: "#06b6d4",
    isBudgetRelevant: false,
    sortOrder: 128,
  },
  {
    id: "cat_einnahmen_sonstige",
    name: "Sonstige Einnahmen",
    kind: "income",
    color: "#22c55e",
    isBudgetRelevant: false,
    sortOrder: 130,
  },

  // --- Neutral ---
  {
    id: "cat_transfer",
    name: "Interner Transfer",
    kind: "transfer",
    color: "#94a3b8",
    isBudgetRelevant: false,
    sortOrder: 140,
  },
] as const;

const LEGACY_CATEGORY_MIGRATIONS: ReadonlyArray<{
  oldId: string;
  newId: string;
}> = [
  { oldId: "cat_restaurant", newId: "cat_auswaerts" },
  { oldId: "cat_gesundheit", newId: "cat_sport" },
  { oldId: "cat_freizeit", newId: "cat_unterhaltung" },
];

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
      .onConflictDoUpdate({
        target: categories.id,
        set: {
          name: cat.name,
          kind: cat.kind,
          color: cat.color,
          isBudgetRelevant: cat.isBudgetRelevant,
          sortOrder: cat.sortOrder,
        },
      });
  }

  // Idempotent migration for legacy category IDs (safe on fresh and existing DBs)
  for (const { oldId, newId } of LEGACY_CATEGORY_MIGRATIONS) {
    const existing = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, oldId))
      .limit(1);
    if (existing.length > 0) {
      await db
        .update(transactions)
        .set({ categoryId: newId })
        .where(eq(transactions.categoryId, oldId));
      await db
        .update(merchantRules)
        .set({ categoryId: newId })
        .where(eq(merchantRules.categoryId, oldId));
      await db.delete(categories).where(eq(categories.id, oldId));
    }
  }

  // Convert legacy expense rows with cat_sparen to proper saving type
  await db
    .update(transactions)
    .set({ type: "saving" })
    .where(
      and(
        eq(transactions.categoryId, "cat_sparen"),
        eq(transactions.type, "expense")
      )
    );

  // Idempotent cleanup of existing transactions (respecting manual overrides)
  const existingTxs = await db
    .select({
      id: transactions.id,
      merchant: transactions.merchant,
      note: transactions.note,
      type: transactions.type,
      categoryId: transactions.categoryId,
      manualOverrideFields: transactions.manualOverrideFields,
    })
    .from(transactions);

  for (const tx of existingTxs) {
    const overrides = new Set(tx.manualOverrideFields ?? []);
    const updates: Partial<typeof transactions.$inferInsert> = {};

    if (!overrides.has("merchant") && /universitaet\s+kassel/i.test(tx.merchant)) {
      updates.merchant = tx.merchant.replace(
        /universitaet\s+kassel/gi,
        "Universität Kassel"
      );
    }

    const hay = `${tx.merchant} ${tx.note}`.toLowerCase();

    // Sparplan is always an investment, never an internal transfer
    if (
      (tx.type === "transfer" || tx.categoryId === "cat_transfer") &&
      /\b(sparplan|savings\s+plan)\b/i.test(hay)
    ) {
      if (!overrides.has("type")) updates.type = "investment";
      if (!overrides.has("categoryId")) updates.categoryId = "cat_investitionen";
    }

    // Re-categorize Trade Republic Saveback / Zinsen previously stored under Sonstige Einnahmen
    if (
      tx.type === "income" &&
      tx.categoryId === "cat_einnahmen_sonstige" &&
      !overrides.has("categoryId")
    ) {
      if (/\b(saveback|cashback|bonus|prämie|reward)\b/i.test(hay)) {
        updates.categoryId = "cat_bonusprogramme";
      } else if (/\b(zinsen|zinsgutschrift|dividende|ausschüttung|kapitalertr)\b/i.test(hay)) {
        updates.categoryId = "cat_kapitalertraege";
      }
    }

    if (Object.keys(updates).length > 0) {
      await db
        .update(transactions)
        .set(updates)
        .where(eq(transactions.id, tx.id));
    }
  }

  // Seed historical net-worth snapshots if empty, or backfill per-account breakdown on previously seeded rows
  const existingNetWorth = await db
    .select({
      id: netWorthSnapshots.id,
      month: netWorthSnapshots.month,
      cashN26Cents: netWorthSnapshots.cashN26Cents,
      cashComdirectCents: netWorthSnapshots.cashComdirectCents,
      cashPhysicalCents: netWorthSnapshots.cashPhysicalCents,
      cashTradeRepublicCents: netWorthSnapshots.cashTradeRepublicCents,
      cashOtherCents: netWorthSnapshots.cashOtherCents,
      depositsCents: netWorthSnapshots.depositsCents,
      debtRepaymentCents: netWorthSnapshots.debtRepaymentCents,
      inflationRateBp: netWorthSnapshots.inflationRateBp,
      avgMonthlyExpensesCents: netWorthSnapshots.avgMonthlyExpensesCents,
    })
    .from(netWorthSnapshots);

  if (existingNetWorth.length === 0) {
    for (const snap of HISTORICAL_NET_WORTH_SNAPSHOTS) {
      await db
        .insert(netWorthSnapshots)
        .values({
          id: `nw_${snap.month}`,
          month: snap.month,
          recordedAt: snap.recordedAt,
          depotCents: snap.depotCents,
          realEstateSavingsCents: snap.realEstateSavingsCents,
          cashN26Cents: snap.cashN26Cents,
          cashComdirectCents: snap.cashComdirectCents,
          cashPaypalCents: snap.cashPaypalCents,
          cashPhysicalCents: snap.cashPhysicalCents,
          cashTradeRepublicCents: snap.cashTradeRepublicCents,
          cashOtherCents: snap.cashOtherCents,
          debtKfwCents: snap.debtKfwCents,
          debtStudierendenwerkCents: snap.debtStudierendenwerkCents,
          debtBafoegCents: snap.debtBafoegCents,
          debtOtherCents: snap.debtOtherCents,
          depositsCents: snap.depositsCents,
          debtRepaymentCents: snap.debtRepaymentCents,
          inflationRateBp: snap.inflationRateBp,
          avgMonthlyExpensesCents: snap.avgMonthlyExpensesCents,
          note: snap.note,
        })
        .onConflictDoNothing();
    }
  } else {
    const histByMonth = new Map(
      HISTORICAL_NET_WORTH_SNAPSHOTS.map((s) => [s.month, s])
    );
    for (const row of existingNetWorth) {
      const hist = histByMonth.get(row.month);
      if (
        hist &&
        row.cashN26Cents === 0 &&
        row.cashComdirectCents === 0 &&
        row.cashPhysicalCents === 0 &&
        row.cashTradeRepublicCents === 0 &&
        row.cashOtherCents > 0
      ) {
        await db
          .update(netWorthSnapshots)
          .set({
            realEstateSavingsCents: hist.realEstateSavingsCents,
            cashN26Cents: hist.cashN26Cents,
            cashComdirectCents: hist.cashComdirectCents,
            cashPaypalCents: hist.cashPaypalCents,
            cashPhysicalCents: hist.cashPhysicalCents,
            cashTradeRepublicCents: hist.cashTradeRepublicCents,
            cashOtherCents: 0,
          })
          .where(eq(netWorthSnapshots.id, row.id));
      }
    }

    // Kennzahlen aus der CSV einmalig nachtragen, sobald noch kein Monat welche hat.
    // Fehlende CSV-Monate werden dabei ergänzt; vorhandene Kontostände bleiben unberührt.
    const hasAnyMetrics = existingNetWorth.some(
      (r) =>
        r.depositsCents !== null ||
        r.debtRepaymentCents !== null ||
        r.inflationRateBp !== null ||
        r.avgMonthlyExpensesCents !== null
    );
    if (!hasAnyMetrics) {
      await db.transaction(async (tx) => {
        for (const snap of HISTORICAL_NET_WORTH_SNAPSHOTS) {
          await tx
            .insert(netWorthSnapshots)
            .values({ id: `nw_${snap.month}`, ...snap })
            .onConflictDoUpdate({
              target: netWorthSnapshots.month,
              set: {
                depositsCents: snap.depositsCents,
                debtRepaymentCents: snap.debtRepaymentCents,
                inflationRateBp: snap.inflationRateBp,
                avgMonthlyExpensesCents: snap.avgMonthlyExpensesCents,
              },
            });
        }
      });
    }
  }
}
