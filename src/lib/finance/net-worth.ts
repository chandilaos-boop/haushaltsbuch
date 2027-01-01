import { getBerlinMonthRange } from "./timezone";

export interface NetWorthSnapshotInput {
  id: string;
  month: string; // YYYY-MM
  recordedAt: string; // YYYY-MM-DD
  depotCents: number;
  realEstateSavingsCents: number;
  cashN26Cents: number;
  cashComdirectCents: number;
  cashPaypalCents: number;
  cashPhysicalCents: number;
  cashTradeRepublicCents: number;
  cashOtherCents: number;
  debtKfwCents: number;
  debtStudierendenwerkCents: number;
  debtBafoegCents: number;
  debtOtherCents: number;
  depositsCents: number | null; // Einzahlungen ins Depot (negativ = Entnahme)
  debtRepaymentCents: number | null; // Tilgung im Monat
  inflationRateBp: number | null; // p. a. in Basispunkten (2,3 % = 230)
  avgMonthlyExpensesCents: number | null; // Ø Monatsausgaben (YTD)
  note: string;
}

/** Stand des Monats vor der ersten Zeile, nur als Vergleichsbasis. */
export interface NetWorthBaseline {
  month: string; // YYYY-MM
  depotCents: number;
  cashAndSavingsCents: number;
  totalDebtCents: number;
  netWorthCents: number;
}

/** FI-Ziel: Nettovermögen = 25 Jahresausgaben. */
export const FI_TARGET_FACTOR = 25;

export interface ComputedNetWorthRow extends NetWorthSnapshotInput {
  liquidCashCents: number;
  totalAssetsCents: number;
  totalDebtCents: number;
  netWorthCents: number;
  deltaNetWorthCents: number | null;
  deltaNetWorthPct: number | null;
  deltaDepotCents: number | null;
  deltaDebtCents: number | null;
  deltaCashAndSavingsCents: number | null;
  depotReturnCents: number | null; // Δ Depot ohne Einzahlungen
  depotReturnPct: number | null;
  deltaDebtExclRepaymentCents: number | null;
  organicChangeCents: number | null; // Δ Netto ohne Einzahlungen & Tilgung
  organicChangePct: number | null;
  organicChangeRealPct: number | null; // abzüglich 1/12 der Inflationsrate
  fiFactor: number | null; // Nettovermögen / Ø Jahresausgaben
  fiProgressPct: number | null;
}

export interface NetWorthReminderState {
  isDue: boolean;
  targetMonth: string; // YYYY-MM
  reason: "month_completed" | "month_ending" | null;
  daysUntilMonthEnd: number;
}

export function getMonthEndDateString(monthKey: string): string {
  const [yStr, mStr] = monthKey.split("-");
  const year = Number.parseInt(yStr ?? "", 10);
  const month = Number.parseInt(mStr ?? "", 10);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return `${monthKey}-28`;
  }
  const { daysInMonth } = getBerlinMonthRange(monthKey);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;
}

function getPreviousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function getBerlinTodayParts(now: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  monthKey: string;
  daysInMonth: number;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = Number(parts.find((p) => p.type === "year")?.value ?? "2026");
  const month = Number(parts.find((p) => p.type === "month")?.value ?? "1");
  const day = Number(parts.find((p) => p.type === "day")?.value ?? "1");
  const monthKey = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
  const { daysInMonth } = getBerlinMonthRange(monthKey);
  return { year, month, day, monthKey, daysInMonth };
}

function roundTo(value: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/**
 * Computes derived totals (Vermögen, Schulden, Nettovermögen) and month-over-month deltas.
 * Returns rows sorted chronologically ascending by `month`.
 * `baseline` is only used if it directly precedes the first snapshot.
 */
export function computeNetWorthSeries(
  snapshots: NetWorthSnapshotInput[],
  baseline?: NetWorthBaseline
): ComputedNetWorthRow[] {
  const sorted = [...snapshots].sort((a, b) => a.month.localeCompare(b.month));
  const result: ComputedNetWorthRow[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i];
    const liquidCashCents =
      s.cashN26Cents +
      s.cashComdirectCents +
      s.cashPaypalCents +
      s.cashPhysicalCents +
      s.cashTradeRepublicCents +
      s.cashOtherCents;
    const totalAssetsCents =
      s.depotCents + s.realEstateSavingsCents + liquidCashCents;
    const totalDebtCents =
      s.debtKfwCents +
      s.debtStudierendenwerkCents +
      s.debtBafoegCents +
      s.debtOtherCents;
    const netWorthCents = totalAssetsCents - totalDebtCents;

    const cashAndSavingsCents = s.realEstateSavingsCents + liquidCashCents;

    let prev: NetWorthBaseline | null = null;
    if (i > 0) {
      const p = result[i - 1];
      prev = {
        month: p.month,
        depotCents: p.depotCents,
        cashAndSavingsCents: p.realEstateSavingsCents + p.liquidCashCents,
        totalDebtCents: p.totalDebtCents,
        netWorthCents: p.netWorthCents,
      };
    } else if (baseline && getPreviousMonthKey(s.month) === baseline.month) {
      prev = baseline;
    }
    const deltaNetWorthCents = prev ? netWorthCents - prev.netWorthCents : null;
    const deltaNetWorthPct =
      prev && prev.netWorthCents !== 0
        ? Math.round(((netWorthCents - prev.netWorthCents) / Math.abs(prev.netWorthCents)) * 1000) /
          10
        : null;
    const deltaDepotCents = prev ? s.depotCents - prev.depotCents : null;
    const deltaDebtCents = prev ? totalDebtCents - prev.totalDebtCents : null;

    const depotReturnCents =
      deltaDepotCents !== null && s.depositsCents !== null
        ? deltaDepotCents - s.depositsCents
        : null;
    const depotReturnPct =
      prev && depotReturnCents !== null && prev.depotCents > 0
        ? roundTo((depotReturnCents / prev.depotCents) * 100, 1)
        : null;
    const organicChangeCents =
      deltaNetWorthCents !== null &&
      s.depositsCents !== null &&
      s.debtRepaymentCents !== null
        ? deltaNetWorthCents - s.depositsCents - s.debtRepaymentCents
        : null;
    const organicPctRaw =
      prev && organicChangeCents !== null && prev.netWorthCents !== 0
        ? (organicChangeCents / Math.abs(prev.netWorthCents)) * 100
        : null;
    const fiFactorRaw =
      s.avgMonthlyExpensesCents !== null && s.avgMonthlyExpensesCents > 0
        ? netWorthCents / (s.avgMonthlyExpensesCents * 12)
        : null;

    result.push({
      ...s,
      liquidCashCents,
      totalAssetsCents,
      totalDebtCents,
      netWorthCents,
      deltaNetWorthCents,
      deltaNetWorthPct,
      deltaDebtCents,
      deltaDepotCents,
      deltaCashAndSavingsCents: prev
        ? cashAndSavingsCents - prev.cashAndSavingsCents
        : null,
      depotReturnCents,
      depotReturnPct,
      deltaDebtExclRepaymentCents:
        deltaDebtCents !== null && s.debtRepaymentCents !== null
          ? deltaDebtCents + s.debtRepaymentCents
          : null,
      organicChangeCents,
      organicChangePct: organicPctRaw !== null ? roundTo(organicPctRaw, 1) : null,
      organicChangeRealPct:
        organicPctRaw !== null && s.inflationRateBp !== null
          ? roundTo(organicPctRaw - s.inflationRateBp / 100 / 12, 1)
          : null,
      fiFactor: fiFactorRaw !== null ? roundTo(fiFactorRaw, 2) : null,
      fiProgressPct:
        fiFactorRaw !== null
          ? roundTo((fiFactorRaw / FI_TARGET_FACTOR) * 100, 2)
          : null,
    });
  }

  return result;
}

/**
 * Determines whether the user should be reminded to record a month-end net-worth snapshot.
 * Triggers when:
 * 1) The previous completed month has no snapshot yet ("month_completed"), OR
 * 2) Today (Europe/Berlin) is within the last 3 days of the current month and the current month has no snapshot yet ("month_ending").
 */
export function getNetWorthReminderState(
  existingMonths: Iterable<string>,
  now: Date = new Date()
): NetWorthReminderState {
  const existing = new Set(existingMonths);
  const { day, monthKey, daysInMonth } = getBerlinTodayParts(now);
  const prevMonthKey = getPreviousMonthKey(monthKey);
  const daysUntilMonthEnd = Math.max(0, daysInMonth - day);

  if (!existing.has(prevMonthKey)) {
    return {
      isDue: true,
      targetMonth: prevMonthKey,
      reason: "month_completed",
      daysUntilMonthEnd,
    };
  }

  if (day >= daysInMonth - 2 && !existing.has(monthKey)) {
    return {
      isDue: true,
      targetMonth: monthKey,
      reason: "month_ending",
      daysUntilMonthEnd,
    };
  }

  return {
    isDue: false,
    targetMonth: monthKey,
    reason: null,
    daysUntilMonthEnd,
  };
}

/**
 * Builds an RFC 5545 .ics calendar reminder for the last day of every month at 18:00 (Europe/Berlin).
 */
export function buildNetWorthReminderIcs(startMonthKey: string): string {
  const endDate = getMonthEndDateString(startMonthKey).replace(/-/g, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Haushaltsbuch//Vermoegensbilanz Erinnerung//DE",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:haushaltsbuch-vermoegensbilanz-monatsende@local",
    `DTSTART;TZID=Europe/Berlin:${endDate}T180000`,
    `DTEND;TZID=Europe/Berlin:${endDate}T181500`,
    "RRULE:FREQ=MONTHLY;BYMONTHDAY=-1",
    "SUMMARY:Haushaltsbuch: Vermögensbilanz zum Monatsende eintragen",
    "DESCRIPTION:Stände im Haushaltsbuch (Tab Vermögensbilanz) aktualisieren: Depot, Immobiliensparkonto, KfW Bank und Studierendenwerk.",
    "BEGIN:VALARM",
    "TRIGGER:-PT0M",
    "ACTION:DISPLAY",
    "DESCRIPTION:Vermögensbilanz zum Monatsende eintragen",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
