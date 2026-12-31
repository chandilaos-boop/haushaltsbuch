"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatCents } from "@/lib/finance/money";
import type { YearlySummaryPayload } from "./types";

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mär",
  "Apr",
  "Mai",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Okt",
  "Nov",
  "Dez",
];

export function YearlyPanel({
  initialYear,
  onSelectMonth,
}: {
  initialYear: number;
  onSelectMonth: (monthKey: string) => void;
}) {
  const [year, setYear] = useState(initialYear);
  const [data, setData] = useState<YearlySummaryPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/yearly?year=${year}`);
      if (res.ok) {
        setData((await res.json()) as YearlySummaryPayload);
      }
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => {
    void load();
  }, [load]);

  const maxBar = data
    ? Math.max(
        10000,
        ...data.months.map((m) =>
          Math.max(m.incomeCents, m.netExpenseCents, 0)
        )
      )
    : 10000;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Jahresübersicht {year}</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Monatsvergleich, Fixkosten-Anteil und Sparquote (Europe/Berlin).
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setYear((y) => y - 1)}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1.5 hover:bg-[var(--surface-muted)]"
            aria-label="Vorheriges Jahr"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-14 text-center text-sm font-semibold tabular-nums">
            {year}
          </span>
          <button
            type="button"
            onClick={() => setYear((y) => y + 1)}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1.5 hover:bg-[var(--surface-muted)]"
            aria-label="Nächstes Jahr"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {loading && !data ? (
        <p className="text-sm text-[var(--text-muted)] py-8 text-center">
          Lade Jahresdaten…
        </p>
      ) : data ? (
        <>
          {/* Annual KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--text-muted)]">Einnahmen {year}</p>
              <p className="text-xl sm:text-2xl font-semibold tabular-nums mt-1.5 text-emerald-700 dark:text-emerald-400">
                {formatCents(data.totals.incomeCents)}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--text-muted)]">Nettoausgaben</p>
              <p className="text-xl sm:text-2xl font-semibold tabular-nums mt-1.5">
                {formatCents(data.totals.netExpenseCents)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 tabular-nums">
                davon Fixkosten: {formatCents(data.totals.recurringExpenseCents)}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--text-muted)]">Jahresüberschuss</p>
              <p
                className={`text-xl sm:text-2xl font-semibold tabular-nums mt-1.5 ${
                  data.totals.surplusCents >= 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-red-600 dark:text-red-400"
                }`}
              >
                {formatCents(data.totals.surplusCents, "EUR", {
                  showSign: true,
                })}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--text-muted)]">Sparquote</p>
              <p className="text-xl sm:text-2xl font-semibold tabular-nums mt-1.5 text-teal-700 dark:text-teal-400">
                {data.totals.savingsRatePct !== null
                  ? `${data.totals.savingsRatePct.toFixed(1).replace(".", ",")} %`
                  : "—"}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 tabular-nums">
                Sparrate: {formatCents(data.totals.wealthBuildingCents)}
              </p>
            </div>
          </div>

          {/* Monthly Bar Chart */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold">Einnahmen vs. Ausgaben</h3>
              <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500/80" />
                  Einnahmen
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-slate-800 dark:bg-zinc-200" />
                  Ausgaben
                </span>
              </div>
            </div>
            <div className="grid grid-cols-12 gap-1.5 sm:gap-2 items-end h-40">
              {data.months.map((m, idx) => {
                const incH = Math.round((Math.max(0, m.incomeCents) / maxBar) * 100);
                const expH = Math.round((Math.max(0, m.netExpenseCents) / maxBar) * 100);
                return (
                  <button
                    key={m.month}
                    type="button"
                    onClick={() => onSelectMonth(m.month)}
                    title={`${SHORT_MONTHS[idx]} ${year}: Einnahmen ${formatCents(m.incomeCents)} · Ausgaben ${formatCents(m.netExpenseCents)}`}
                    className="flex flex-col items-center gap-1.5 h-full justify-end group"
                  >
                    <div className="w-full flex items-end justify-center gap-0.5 flex-1">
                      <div
                        className="w-1/2 max-w-3 rounded-t bg-emerald-500/80 group-hover:opacity-80 transition-all"
                        style={{ height: `${Math.max(incH, m.incomeCents > 0 ? 3 : 0)}%` }}
                      />
                      <div
                        className="w-1/2 max-w-3 rounded-t bg-slate-800 dark:bg-zinc-200 group-hover:opacity-80 transition-all"
                        style={{ height: `${Math.max(expH, m.netExpenseCents > 0 ? 3 : 0)}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-[var(--text-muted)]">
                      {SHORT_MONTHS[idx]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Monthly Table */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
            {(() => {
              const activeMonths = data.months.filter(
                (m) =>
                  m.incomeCents > 0 ||
                  m.netExpenseCents > 0 ||
                  m.wealthBuildingCents !== 0
              );
              const ytdCount = Math.max(1, activeMonths.length);
              const avgIncome = Math.round(data.totals.incomeCents / ytdCount);
              const avgExpense = Math.round(
                data.totals.netExpenseCents / ytdCount
              );
              const avgFix = Math.round(
                data.totals.recurringExpenseCents / ytdCount
              );
              const avgVar = Math.round(
                data.totals.oneTimeExpenseCents / ytdCount
              );
              const avgSurplus = Math.round(
                data.totals.surplusCents / ytdCount
              );
              const avgWealth = Math.round(
                data.totals.wealthBuildingCents / ytdCount
              );

              return (
                <table className="w-full text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-left text-[var(--text-muted)]">
                      <th className="py-3 px-4 font-medium">Monat</th>
                      <th className="py-3 px-3 font-medium text-right">
                        Einnahmen
                      </th>
                      <th className="py-3 px-3 font-medium text-right">
                        Ausgaben
                      </th>
                      <th className="py-3 px-3 font-medium text-right hidden sm:table-cell">
                        davon Fix
                      </th>
                      <th className="py-3 px-3 font-medium text-right hidden sm:table-cell">
                        davon Variabel
                      </th>
                      <th className="py-3 px-3 font-bold text-right text-[var(--text)]">
                        Überschuss
                      </th>
                      <th className="py-3 px-3 font-medium text-right hidden md:table-cell">
                        Sparrate
                      </th>
                      <th className="py-3 px-4 font-medium text-right hidden md:table-cell">
                        Sparquote
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] tabular-nums">
                    {data.months.map((m, idx) => (
                      <tr
                        key={m.month}
                        onClick={() => onSelectMonth(m.month)}
                        className="cursor-pointer hover:bg-[var(--surface-muted)]/60 transition"
                      >
                        <td className="py-2.5 px-4 font-medium whitespace-nowrap">
                          {SHORT_MONTHS[idx]} {year}
                        </td>
                        <td className="py-2.5 px-3 text-right text-sky-700 dark:text-sky-400 whitespace-nowrap">
                          {formatCents(m.incomeCents)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-amber-700 dark:text-amber-400 whitespace-nowrap">
                          {formatCents(m.netExpenseCents)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[var(--text-muted)] hidden sm:table-cell whitespace-nowrap">
                          {formatCents(m.recurringExpenseCents)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[var(--text-muted)] hidden sm:table-cell whitespace-nowrap">
                          {formatCents(m.oneTimeExpenseCents)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-bold whitespace-nowrap ${
                            m.surplusCents >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-red-600 dark:text-red-400"
                          }`}
                        >
                          {formatCents(m.surplusCents, "EUR", {
                            showSign: true,
                          })}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right hidden md:table-cell whitespace-nowrap ${
                            m.wealthBuildingCents >= 0
                              ? "text-teal-700 dark:text-teal-400"
                              : "text-red-600 dark:text-red-400"
                          }`}
                        >
                          {formatCents(m.wealthBuildingCents)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right hidden md:table-cell whitespace-nowrap ${
                            m.savingsRatePct !== null && m.savingsRatePct < 0
                              ? "text-red-600 dark:text-red-400"
                              : "text-[var(--text-muted)]"
                          }`}
                        >
                          {m.savingsRatePct !== null
                            ? `${m.savingsRatePct.toFixed(1).replace(".", ",")} %`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-[var(--border)] bg-[var(--surface-muted)]/60 font-semibold tabular-nums">
                    <tr>
                      <td className="py-3 px-4 whitespace-nowrap">
                        Ø YTD ({activeMonths.length} Mo.)
                      </td>
                      <td className="py-3 px-3 text-right text-sky-700 dark:text-sky-400 whitespace-nowrap">
                        {formatCents(avgIncome)}
                      </td>
                      <td className="py-3 px-3 text-right text-amber-700 dark:text-amber-400 whitespace-nowrap">
                        {formatCents(avgExpense)}
                      </td>
                      <td className="py-3 px-3 text-right text-[var(--text-muted)] hidden sm:table-cell whitespace-nowrap">
                        {formatCents(avgFix)}
                      </td>
                      <td className="py-3 px-3 text-right text-[var(--text-muted)] hidden sm:table-cell whitespace-nowrap">
                        {formatCents(avgVar)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-bold whitespace-nowrap ${
                          avgSurplus >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {formatCents(avgSurplus, "EUR", { showSign: true })}
                      </td>
                      <td
                        className={`py-3 px-3 text-right hidden md:table-cell whitespace-nowrap ${
                          avgWealth >= 0
                            ? "text-teal-700 dark:text-teal-400"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {formatCents(avgWealth)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right hidden md:table-cell whitespace-nowrap ${
                          data.totals.savingsRatePct !== null &&
                          data.totals.savingsRatePct < 0
                            ? "text-red-600 dark:text-red-400"
                            : "text-teal-700 dark:text-teal-400"
                        }`}
                      >
                        {data.totals.savingsRatePct !== null
                          ? `${data.totals.savingsRatePct.toFixed(1).replace(".", ",")} %`
                          : "—"}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              );
            })()}
          </div>

          {/* Depot & Vermögensaufbau Detailtabelle */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
            <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">
                  Depot & Vermögensaufbau {year}
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Einzahlungen ins Depot, Depot-Entnahmen, Sparen und
                  Schuldentilgung je Monat.
                </p>
              </div>
            </div>
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-left text-[var(--text-muted)]">
                  <th className="py-2.5 px-4 font-medium">Monat</th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Zu Depot (+)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Aus Depot (−)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right hidden sm:table-cell">
                    Sparen
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Schuldentilgung
                  </th>
                  <th className="py-2.5 px-4 font-semibold text-right text-[var(--text)]">
                    Sparrate
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] tabular-nums">
                {data.months.map((m, idx) => (
                  <tr
                    key={m.month}
                    onClick={() => onSelectMonth(m.month)}
                    className="cursor-pointer hover:bg-[var(--surface-muted)]/60 transition"
                  >
                    <td className="py-2 px-4 font-medium whitespace-nowrap">
                      {SHORT_MONTHS[idx]} {year}
                    </td>
                    <td className="py-2 px-3 text-right text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {(m.investmentInCents ?? 0) > 0
                        ? formatCents(m.investmentInCents ?? 0)
                        : "—"}
                    </td>
                    <td className="py-2 px-3 text-right text-red-600 dark:text-red-400 whitespace-nowrap">
                      {(m.investmentOutCents ?? 0) > 0
                        ? `−${formatCents(m.investmentOutCents ?? 0)}`
                        : "—"}
                    </td>
                    <td className="py-2 px-3 text-right text-[var(--text-muted)] hidden sm:table-cell whitespace-nowrap">
                      {m.savingNetCents !== 0
                        ? formatCents(m.savingNetCents, "EUR", {
                            showSign: true,
                          })
                        : "—"}
                    </td>
                    <td className="py-2 px-3 text-right text-sky-700 dark:text-sky-400 whitespace-nowrap">
                      {m.debtRepaymentCents > 0
                        ? formatCents(m.debtRepaymentCents)
                        : "—"}
                    </td>
                    <td
                      className={`py-2 px-4 text-right font-semibold whitespace-nowrap ${
                        m.wealthBuildingCents >= 0
                          ? "text-teal-700 dark:text-teal-400"
                          : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {formatCents(m.wealthBuildingCents, "EUR", {
                        showSign: true,
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-[var(--border)] bg-[var(--surface-muted)]/60 font-semibold tabular-nums">
                <tr>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    Gesamt {year}
                  </td>
                  <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                    {formatCents(data.totals.investmentInCents ?? 0)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-red-600 dark:text-red-400 whitespace-nowrap">
                    {(data.totals.investmentOutCents ?? 0) > 0
                      ? `−${formatCents(data.totals.investmentOutCents ?? 0)}`
                      : "0,00 €"}
                  </td>
                  <td className="py-2.5 px-3 text-right text-[var(--text-muted)] hidden sm:table-cell whitespace-nowrap">
                    {formatCents(data.totals.savingNetCents)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-sky-700 dark:text-sky-400 whitespace-nowrap">
                    {formatCents(data.totals.debtRepaymentCents)}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right whitespace-nowrap ${
                      data.totals.wealthBuildingCents >= 0
                        ? "text-teal-700 dark:text-teal-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {formatCents(data.totals.wealthBuildingCents, "EUR", {
                      showSign: true,
                    })}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
