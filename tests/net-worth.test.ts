import { describe, expect, it } from "vitest";
import { createDatabase } from "@/db/client";
import { netWorthSnapshots } from "@/db/schema";
import {
  buildNetWorthReminderIcs,
  computeNetWorthSeries,
  getMonthEndDateString,
  getNetWorthReminderState,
} from "@/lib/finance/net-worth";
import {
  HISTORICAL_NET_WORTH_BASELINE,
  HISTORICAL_NET_WORTH_SNAPSHOTS,
} from "@/lib/finance/net-worth-history";
import { seedDefaults } from "@/db/seed";
import { eq } from "drizzle-orm";

describe("Vermögensbilanz (Berechnung, Historie & Monatsende-Erinnerung)", () => {
  it("berechnet Vermögen, Schulden, Nettovermögen und Vormonats-Differenzen exakt passend zur CSV", () => {
    const series = computeNetWorthSeries(
      HISTORICAL_NET_WORTH_SNAPSHOTS.map((s) => ({
        id: `nw_${s.month}`,
        ...s,
      }))
    );

    expect(series).toHaveLength(23);
    expect(series[0]).toMatchObject({
      month: "2025-01",
      totalAssetsCents: 9634400,
      totalDebtCents: 5340353,
      netWorthCents: 4294047,
      deltaNetWorthCents: null,
    });

    const latest = series[series.length - 1];
    expect(latest).toMatchObject({
      month: "2026-11",
      depotCents: 9629000,
      realEstateSavingsCents: 10502,
      cashN26Cents: 368186,
      cashComdirectCents: 30928,
      cashPaypalCents: 0,
      cashPhysicalCents: 38500,
      cashTradeRepublicCents: 1246,
      liquidCashCents: 438860,
      totalAssetsCents: 10078362,
      debtKfwCents: 4424555,
      debtStudierendenwerkCents: 234000,
      totalDebtCents: 4658555,
      netWorthCents: 5419807,
      deltaNetWorthCents: 175872,
    });
  });

  it("erinnert zum Monatsende und bei fehlendem abgeschlossenen Vormonat", () => {
    const monthsUpToNov2026 = HISTORICAL_NET_WORTH_SNAPSHOTS.map((s) => s.month);

    // Mitte Dezember 2026 (Nov 2026 vorhanden) -> noch keine Erinnerung
    expect(
      getNetWorthReminderState(monthsUpToNov2026, new Date("2026-12-15T12:00:00Z"))
    ).toMatchObject({
      isDue: false,
      targetMonth: "2026-12",
      reason: null,
    });

    // Letzte 3 Tage im Dezember 2026 -> Erinnerung für 2026-12 aktiv
    expect(
      getNetWorthReminderState(monthsUpToNov2026, new Date("2026-12-30T12:00:00Z"))
    ).toMatchObject({
      isDue: true,
      targetMonth: "2026-12",
      reason: "month_ending",
    });

    // 1. Januar 2027, 2026-12 fehlt noch -> Erinnerung für 2026-12 aktiv
    expect(
      getNetWorthReminderState(monthsUpToNov2026, new Date("2027-01-01T10:00:00Z"))
    ).toMatchObject({
      isDue: true,
      targetMonth: "2026-12",
      reason: "month_completed",
    });

    // Sobald 2026-12 eingetragen ist -> keine Erinnerung am 1. Januar 2027
    expect(
      getNetWorthReminderState(
        [...monthsUpToNov2026, "2026-12"],
        new Date("2027-01-01T10:00:00Z")
      )
    ).toMatchObject({
      isDue: false,
      targetMonth: "2027-01",
      reason: null,
    });
  });

  it("ermittelt korrekte Monatsend-Stichtage und erzeugt gültige .ics-Erinnerung", () => {
    expect(getMonthEndDateString("2026-02")).toBe("2026-02-28");
    expect(getMonthEndDateString("2024-02")).toBe("2024-02-29");
    expect(getMonthEndDateString("2026-12")).toBe("2026-12-31");

    const ics = buildNetWorthReminderIcs("2027-01");
    expect(ics).toContain("RRULE:FREQ=MONTHLY;BYMONTHDAY=-1");
    expect(ics).toContain("DTSTART;TZID=Europe/Berlin:20270131T180000");
  });

  it("seeded alle 23 historischen Monate automatisch in die Datenbank", async () => {
    const { db, close } = await createDatabase("pglite://memory");
    try {
      const rows = await db.select().from(netWorthSnapshots);
      expect(rows).toHaveLength(23);
    } finally {
      await close();
    }
  });

  it("leitet die Monatskennzahlen wie in der CSV ab", () => {
    const series = computeNetWorthSeries(
      HISTORICAL_NET_WORTH_SNAPSHOTS.map((s) => ({ id: s.month, ...s })),
      HISTORICAL_NET_WORTH_BASELINE
    );
    const byMonth = new Map(series.map((r) => [r.month, r]));

    expect(byMonth.get("2025-01")).toMatchObject({
      deltaNetWorthCents: 22348,
      deltaCashAndSavingsCents: -65100,
      depotReturnCents: 247300,
      organicChangeCents: -32208,
      fiFactor: 1.64,
      fiProgressPct: 6.56,
    });
    // Entnahme: negative Einzahlung erhöht die bereinigte Entwicklung
    expect(byMonth.get("2026-06")).toMatchObject({
      depositsCents: -245000,
      depotReturnCents: 102057,
      deltaDebtExclRepaymentCents: 25690,
      organicChangeCents: 107067,
      organicChangePct: 1.9,
    });
  });

  it("trägt Kennzahlen einmalig nach, ohne Kontostände oder spätere Änderungen zu überschreiben", async () => {
    const { db, close } = await createDatabase("pglite://memory");
    const load = async (month: string) =>
      (
        await db
          .select()
          .from(netWorthSnapshots)
          .where(eq(netWorthSnapshots.month, month))
      )[0];
    try {
      // Zustand vor der Migration: keine Kennzahlen, ein Stand von Hand geändert, ein Monat fehlt
      await db.update(netWorthSnapshots).set({
        depositsCents: null,
        debtRepaymentCents: null,
        inflationRateBp: null,
        avgMonthlyExpensesCents: null,
      });
      await db
        .update(netWorthSnapshots)
        .set({ depotCents: 123 })
        .where(eq(netWorthSnapshots.month, "2026-11"));
      await db
        .delete(netWorthSnapshots)
        .where(eq(netWorthSnapshots.month, "2025-03"));

      await seedDefaults(db);
      expect(await load("2026-11")).toMatchObject({
        depotCents: 123,
        depositsCents: 5000,
        avgMonthlyExpensesCents: 282113,
      });
      expect(await load("2025-03")).toMatchObject({ depositsCents: 505000 });

      await db
        .update(netWorthSnapshots)
        .set({ depositsCents: 999 })
        .where(eq(netWorthSnapshots.month, "2026-11"));
      await db
        .delete(netWorthSnapshots)
        .where(eq(netWorthSnapshots.month, "2025-03"));
      await seedDefaults(db);
      expect((await load("2026-11"))?.depositsCents).toBe(999);
      expect(await load("2025-03")).toBeUndefined();
    } finally {
      await close();
    }
  });
});
