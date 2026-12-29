import { describe, it, expect } from "vitest";
import {
  extractAllAmounts,
  parseNumberStringToCents,
  parseUserAmountToCents,
} from "@/lib/finance/money";
import {
  berlinWallTimeToUtc,
  getBerlinMonthKey,
  getBerlinMonthRange,
  parseBerlinDateTime,
} from "@/lib/finance/timezone";
import { computeMonthlySummary } from "@/lib/finance/summary";
import { DEFAULT_CATEGORIES } from "@/db/seed";

describe("Geld- und Zahlenparsing (Integer-Cent)", () => {
  it("parst deutsche und internationale Beträge exakt als Cent", () => {
    expect(parseNumberStringToCents("1.234,56")).toBe(123456);
    expect(parseNumberStringToCents("45,34")).toBe(4534);
    expect(parseNumberStringToCents("1.800")).toBe(180000);
    expect(parseNumberStringToCents("19.99")).toBe(1999);
    expect(parseNumberStringToCents("1,234.50")).toBe(123450);
    expect(parseUserAmountToCents("1.800,00 €")).toBe(180000);
    expect(parseNumberStringToCents("abc")).toBeNull();
  });

  it("extrahiert Beträge mit Währung und Vorzeichen", () => {
    const res = extractAllAmounts("Du hast -45,30 € bei REWE bezahlt");
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      amountCents: 4530,
      currency: "EUR",
      sign: -1,
    });

    const usd = extractAllAmounts("Card payment of $19.99 at OpenAI");
    expect(usd).toHaveLength(1);
    expect(usd[0]).toMatchObject({
      amountCents: 1999,
      currency: "USD",
    });
  });
});

describe("Zeitzone Europe/Berlin & Monatsgrenzen", () => {
  it("trennt Monatswechsel exakt nach Europe/Berlin (inkl. Sommer-/Winterzeit)", () => {
    const marchEnd = parseBerlinDateTime("31.03.2026, 23:45");
    const aprilStart = parseBerlinDateTime("01.04.2026, 00:15");
    expect(marchEnd).not.toBeNull();
    expect(aprilStart).not.toBeNull();

    expect(getBerlinMonthKey(marchEnd!)).toBe("2026-03");
    expect(getBerlinMonthKey(aprilStart!)).toBe("2026-04");

    const { startUtc, endUtc } = getBerlinMonthRange("2026-04");
    expect(marchEnd! < startUtc).toBe(true);
    expect(aprilStart! >= startUtc && aprilStart! < endUtc).toBe(true);
  });
});

describe("Monatsberechnung & Abnahmekriterium", () => {
  const categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }));

  it("erfüllt exakt das Abnahmebeispiel: 3.000 € Einnahmen, 1.200 € Nettoausgaben, 1.800 € Budget -> 1.800 € Überschuss, 600 € Puffer", () => {
    const summary = computeMonthlySummary({
      month: "2026-12",
      budgetCents: 180000,
      categories,
      transactions: [
        {
          id: "t1",
          occurredAt: berlinWallTimeToUtc(2026, 12, 1, 9, 0),
          amountCents: 300000,
          currency: "EUR",
          type: "income",
          categoryId: "cat_gehalt",
          status: "confirmed",
        },
        {
          id: "t2",
          occurredAt: berlinWallTimeToUtc(2026, 12, 5, 14, 0),
          amountCents: 125000,
          currency: "EUR",
          type: "expense",
          categoryId: "cat_wohnen",
          status: "confirmed",
        },
        {
          id: "t3",
          occurredAt: berlinWallTimeToUtc(2026, 12, 10, 11, 0),
          amountCents: 5000,
          currency: "EUR",
          type: "refund",
          categoryId: "cat_wohnen",
          status: "confirmed",
        },
        // Internal transfer MUST NOT affect sums
        {
          id: "t4",
          occurredAt: berlinWallTimeToUtc(2026, 12, 12, 10, 0),
          amountCents: 50000,
          currency: "EUR",
          type: "transfer",
          categoryId: "cat_transfer",
          status: "confirmed",
        },
        // Pending card reservation MUST NOT affect confirmed sums
        {
          id: "t5",
          occurredAt: berlinWallTimeToUtc(2026, 12, 13, 18, 0),
          amountCents: 8000,
          currency: "EUR",
          type: "expense",
          categoryId: "cat_restaurant",
          status: "pending_card",
        },
      ],
    });

    expect(summary.incomeCents).toBe(300000);
    expect(summary.grossExpenseCents).toBe(125000);
    expect(summary.refundCents).toBe(5000);
    expect(summary.netExpenseCents).toBe(120000);
    expect(summary.surplusCents).toBe(180000);
    expect(summary.budgetRemainingCents).toBe(60000);
    expect(summary.transferCount).toBe(1);
    expect(summary.pendingCardCount).toBe(1);
  });

  it("zeigt ohne konfiguriertes Budget keinen fiktiven Puffer und trennt Fremdwährungen", () => {
    const summary = computeMonthlySummary({
      month: "2026-12",
      budgetCents: null,
      categories,
      transactions: [
        {
          id: "t1",
          occurredAt: berlinWallTimeToUtc(2026, 12, 3, 10, 0),
          amountCents: 5000,
          currency: "EUR",
          type: "expense",
          categoryId: "cat_lebensmittel",
          status: "confirmed",
        },
        {
          id: "t2",
          occurredAt: berlinWallTimeToUtc(2026, 12, 4, 15, 0),
          amountCents: 2500,
          currency: "USD",
          type: "expense",
          categoryId: "cat_abos",
          status: "confirmed",
        },
      ],
    });

    expect(summary.budgetCents).toBeNull();
    expect(summary.budgetRemainingCents).toBeNull();
    expect(summary.netExpenseCents).toBe(5000);
    expect(summary.foreignCurrencies).toEqual([
      {
        currency: "USD",
        incomeCents: 0,
        netExpenseCents: 2500,
        transactionCount: 1,
      },
    ]);
  });

  it("trennt Sparen, Investitionen und Schuldentilgung von Ausgaben und berechnet Sparrate/Sparquote", () => {
    const summary = computeMonthlySummary({
      month: "2026-12",
      budgetCents: 200000,
      categories,
      transactions: [
        {
          id: "inc1",
          occurredAt: berlinWallTimeToUtc(2026, 12, 1, 8, 0),
          amountCents: 400000,
          currency: "EUR",
          type: "income",
          categoryId: "cat_gehalt",
          status: "confirmed",
        },
        {
          id: "exp1",
          occurredAt: berlinWallTimeToUtc(2026, 12, 2, 10, 0),
          amountCents: 100000,
          currency: "EUR",
          type: "expense",
          categoryId: "cat_wohnen",
          status: "confirmed",
          isRecurring: true,
        },
        {
          id: "sav1",
          occurredAt: berlinWallTimeToUtc(2026, 12, 3, 10, 0),
          amountCents: 50000,
          currency: "EUR",
          type: "saving",
          categoryId: "cat_sparen",
          status: "confirmed",
        },
        {
          id: "sav2",
          occurredAt: berlinWallTimeToUtc(2026, 12, 15, 10, 0),
          amountCents: 10000,
          currency: "EUR",
          type: "saving_withdrawal",
          categoryId: "cat_sparen",
          status: "confirmed",
        },
        {
          id: "inv1",
          occurredAt: berlinWallTimeToUtc(2026, 12, 4, 10, 0),
          amountCents: 20000,
          currency: "EUR",
          type: "investment",
          categoryId: "cat_investitionen",
          status: "confirmed",
        },
        {
          id: "debt1",
          occurredAt: berlinWallTimeToUtc(2026, 12, 5, 10, 0),
          amountCents: 40000,
          currency: "EUR",
          type: "debt_repayment",
          categoryId: "cat_schuldentilgung",
          status: "confirmed",
        },
        {
          id: "tr1",
          occurredAt: berlinWallTimeToUtc(2026, 12, 6, 10, 0),
          amountCents: 30000,
          currency: "EUR",
          type: "transfer",
          categoryId: "cat_transfer",
          status: "confirmed",
        },
      ],
    });

    // Vermögensaufbau zählt NICHT als Ausgabe oder ins Budget
    expect(summary.netExpenseCents).toBe(100000);
    expect(summary.budgetRelevantNetExpenseCents).toBe(100000);
    expect(summary.budgetRemainingCents).toBe(100000);
    expect(summary.surplusCents).toBe(300000);

    // Vermögensaufbau: Sparen (500 - 100) + Invest (200) + Schuldentilgung (400) = 1.000 EUR
    expect(summary.savingNetCents).toBe(40000);
    expect(summary.investmentNetCents).toBe(20000);
    expect(summary.debtRepaymentCents).toBe(40000);
    expect(summary.wealthBuildingCents).toBe(100000);
    expect(summary.savingsRatePct).toBe(25);
    expect(summary.transferCount).toBe(1);
  });
});
