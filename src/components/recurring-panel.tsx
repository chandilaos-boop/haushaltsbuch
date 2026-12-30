"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  LayoutList,
  MinusCircle,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { formatCents } from "@/lib/finance/money";
import { formatRecurrenceLabel } from "@/lib/finance/merchant-rules";
import {
  formatBerlinDateGroupLabel,
  formatBerlinMonthLabel,
  getBerlinDateKey,
} from "@/lib/finance/timezone";
import type { TransactionType } from "@/lib/finance/transaction-types";
import { MerchantAvatar } from "./merchant-avatar";
import type { AccountDTO, CategoryDTO } from "./types";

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

interface RecurringMonthCellDTO {
  month: number;
  status: "booked" | "due" | "none";
  amountCents: number;
}

interface RecurringItemDTO {
  key: string;
  merchant: string;
  categoryId: string | null;
  accountId: string | null;
  type: TransactionType;
  recurrenceIntervalValue: number;
  recurrenceIntervalUnit: "days" | "weeks" | "months" | "years";
  latestAmountCents: number;
  monthlyEquivalentCents: number;
  currency: string;
  latestOccurredAt: string | null;
  bookedInMonth: boolean;
  dueInMonth: boolean;
  dueMonths: number[];
  monthAmountCents: number;
  monthSchedule: RecurringMonthCellDTO[];
  occurrenceCount: number;
  ruleId: string | null;
  latestTransactionId: string | null;
}

interface RecurringCategoryGroupDTO {
  categoryId: string;
  categoryName: string;
  color: string;
  monthlyTotalCents: number;
  yearlyTotalCents: number;
  bookedThisMonthCents: number;
  dueThisMonthCents: number;
  items: RecurringItemDTO[];
}

interface RecurringPayload {
  month: string;
  year: number;
  selectedMonthNum: number;
  totals: {
    fixedMonthlyCents: number;
    fixedYearlyCents: number;
    fixedBookedThisMonthCents: number;
    fixedDueThisMonthCents: number;
    fixedExpectedRemainingCents: number;
    fixedItemCount: number;
    wealthMonthlyCents: number;
    wealthYearlyCents: number;
    wealthBookedThisMonthCents: number;
    wealthDueThisMonthCents: number;
    wealthItemCount: number;
  };
  fixedMonthTotalsCents: number[];
  wealthMonthTotalsCents: number[];
  groups: RecurringCategoryGroupDTO[];
  wealthGroups: RecurringCategoryGroupDTO[];
  rulesCount: number;
  accounts: AccountDTO[];
  categories: CategoryDTO[];
}

function formatDueMonthsHint(dueMonths: number[]): string {
  if (dueMonths.length === 0 || dueMonths.length === 12) return "";
  return dueMonths.map((m) => SHORT_MONTHS[m - 1]).join(", ");
}

function compactEuro(cents: number): string {
  if (cents === 0) return "—";
  const val = cents / 100;
  return val % 1 === 0
    ? `${val.toFixed(0)} €`
    : `${val.toFixed(2).replace(".", ",")} €`;
}

export function RecurringPanel({
  month,
  refreshTick,
  onDataChanged,
  onOpenTransactionsForCategory,
}: {
  month: string;
  refreshTick: number;
  onDataChanged: () => void;
  onOpenTransactionsForCategory: (categoryId: string) => void;
}) {
  const [data, setData] = useState<RecurringPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"categories" | "calendar">(
    "categories"
  );
  const [selectedCategory, setSelectedCategory] = useState<string>("all");

  const [seeding, setSeeding] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [showAddRule, setShowAddRule] = useState(false);
  const [matchPattern, setMatchPattern] = useState("");
  const [normalizedMerchant, setNormalizedMerchant] = useState("");
  const [ruleCategoryId, setRuleCategoryId] = useState("cat_abos");
  const [intervalValue, setIntervalValue] = useState("1");
  const [intervalUnit, setIntervalUnit] = useState<
    "days" | "weeks" | "months" | "years"
  >("months");
  const [applyToExisting, setApplyToExisting] = useState(true);
  const [savingRule, setSavingRule] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/recurring?month=${encodeURIComponent(month)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        setData((await res.json()) as RecurringPayload);
      }
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  async function handleSeedDefaults() {
    setSeeding(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/merchant-rules/seed-defaults", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applyToExisting: true }),
      });
      if (res.ok) {
        const resData = (await res.json()) as {
          insertedRulesCount: number;
          updatedRulesCount?: number;
          updatedTransactionsCount: number;
          totalRulesCount: number;
        };
        setStatusMessage(
          `${resData.insertedRulesCount} neue, ${resData.updatedRulesCount ?? 0} aktualisierte Regeln (${resData.totalRulesCount} gesamt), ${resData.updatedTransactionsCount} Buchungen korrigiert.`
        );
        await load();
        onDataChanged();
      } else {
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setStatusMessage(
          errData.error
            ? `Fehler: ${errData.error}`
            : `Standard-Regeln konnten nicht angewendet werden (HTTP ${res.status}).`
        );
      }
    } finally {
      setSeeding(false);
    }
  }

  async function handleDeactivateItem(item: RecurringItemDTO) {
    setStatusMessage(null);
    const res = await fetch("/api/merchant-rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        matchPattern: item.merchant.toLowerCase(),
        normalizedMerchant: item.merchant,
        categoryId: item.categoryId,
        isRecurring: false,
        recurrenceIntervalValue: null,
        recurrenceIntervalUnit: null,
        applyToExisting: true,
      }),
    });
    if (res.ok) {
      setStatusMessage(`„${item.merchant}“ als beendet markiert.`);
      await load();
      onDataChanged();
    }
  }

  async function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    if (!matchPattern.trim()) return;
    setSavingRule(true);
    setStatusMessage(null);
    try {
      const parsedInterval = Math.max(
        1,
        Number.parseInt(intervalValue, 10) || 1
      );
      const res = await fetch("/api/merchant-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matchPattern: matchPattern.trim(),
          normalizedMerchant: normalizedMerchant.trim() || null,
          categoryId: ruleCategoryId,
          isRecurring: true,
          recurrenceIntervalValue: parsedInterval,
          recurrenceIntervalUnit: intervalUnit,
          applyToExisting,
        }),
      });
      if (res.ok) {
        const resData = (await res.json()) as {
          updatedTransactionsCount?: number;
        };
        setMatchPattern("");
        setNormalizedMerchant("");
        setShowAddRule(false);
        setStatusMessage(
          `Regel gespeichert${resData.updatedTransactionsCount ? ` (${resData.updatedTransactionsCount} Buchungen aktualisiert)` : ""}.`
        );
        await load();
        onDataChanged();
      }
    } finally {
      setSavingRule(false);
    }
  }

  const accountMap = new Map(
    (data?.accounts ?? []).map((a) => [a.id, a.name])
  );
  const monthLabel = formatBerlinMonthLabel(month);

  const visibleGroups = (data?.groups ?? []).filter(
    (g) => selectedCategory === "all" || g.categoryId === selectedCategory
  );
  const showWealth =
    selectedCategory === "all" || selectedCategory === "__wealth__";

  const selectableCategories = (data?.categories ?? []).filter(
    (c) =>
      c.kind === "expense" ||
      c.kind === "debt_repayment" ||
      c.kind === "investment" ||
      c.kind === "saving"
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Fixkosten & Abos</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Übersicht aller Zyklen und Fälligkeiten je Monat ({monthLabel}).
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedDefaults()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
            {seeding ? "Kategorisiere…" : "Standard-Regeln anwenden"}
          </button>
          <button
            type="button"
            onClick={() => setShowAddRule((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 text-white px-3 py-2 text-xs font-medium hover:bg-teal-700"
          >
            {showAddRule ? (
              <>
                <X className="h-3.5 w-3.5" />
                Schließen
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                Abo / Fixkosten-Regel
              </>
            )}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-xl border border-teal-500/30 bg-teal-500/10 px-4 py-2.5 text-xs text-teal-800 dark:text-teal-200 flex items-center justify-between gap-2">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-teal-700 dark:text-teal-300 hover:opacity-75"
            aria-label="Hinweis schließen"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Inline Add Rule Form */}
      {showAddRule && (
        <form
          onSubmit={handleCreateRule}
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
        >
          <h3 className="text-sm font-semibold">
            Neue Fixkosten- oder Abo-Regel
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-[var(--text-muted)]">
                Suchmuster (z. B. freenet, cursor)
              </span>
              <input
                type="text"
                required
                value={matchPattern}
                onChange={(e) => setMatchPattern(e.target.value)}
                placeholder="z. B. dartson"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[var(--text-muted)]">
                Anzeigename (optional)
              </span>
              <input
                type="text"
                value={normalizedMerchant}
                onChange={(e) => setNormalizedMerchant(e.target.value)}
                placeholder="z. B. DartsOn"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[var(--text-muted)]">Kategorie</span>
              <select
                value={ruleCategoryId}
                onChange={(e) => setRuleCategoryId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              >
                {selectableCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="space-y-1 text-xs">
              <span className="text-[var(--text-muted)]">Intervall</span>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={intervalValue}
                  onChange={(e) => setIntervalValue(e.target.value)}
                  className="w-16 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 py-2 text-xs tabular-nums"
                />
                <select
                  value={intervalUnit}
                  onChange={(e) =>
                    setIntervalUnit(
                      e.target.value as "days" | "weeks" | "months" | "years"
                    )
                  }
                  className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 py-2 text-xs"
                >
                  <option value="months">Monat(e)</option>
                  <option value="years">Jahr(e)</option>
                  <option value="weeks">Woche(n)</option>
                  <option value="days">Tag(e)</option>
                </select>
              </div>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <input
                type="checkbox"
                checked={applyToExisting}
                onChange={(e) => setApplyToExisting(e.target.checked)}
                className="rounded border-[var(--border)]"
              />
              Direkt auf bestehende Buchungen anwenden
            </label>
            <button
              type="submit"
              disabled={savingRule}
              className="rounded-xl bg-teal-600 text-white px-4 py-2 text-xs font-medium hover:bg-teal-700 disabled:opacity-50"
            >
              {savingRule ? "Speichere…" : "Regel speichern"}
            </button>
          </div>
        </form>
      )}

      {loading && !data ? (
        <p className="text-sm text-[var(--text-muted)] py-8 text-center">
          Lade Fixkosten & Abos…
        </p>
      ) : data ? (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--text-muted)]">
                Ø Fixkosten / Monat
              </p>
              <p className="text-xl sm:text-2xl font-semibold tabular-nums mt-1.5">
                {formatCents(data.totals.fixedMonthlyCents)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 tabular-nums">
                {data.totals.fixedItemCount} Posten ·{" "}
                {formatCents(data.totals.fixedYearlyCents)} / Jahr
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--text-muted)] capitalize">
                Fällig ({monthLabel})
              </p>
              <p className="text-xl sm:text-2xl font-semibold tabular-nums mt-1.5">
                {formatCents(data.totals.fixedDueThisMonthCents)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 tabular-nums">
                nur in diesem Monat fällige Posten
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--text-muted)] capitalize">
                Gebucht ({monthLabel})
              </p>
              <p className="text-xl sm:text-2xl font-semibold tabular-nums mt-1.5 text-teal-700 dark:text-teal-400">
                {formatCents(data.totals.fixedBookedThisMonthCents)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 tabular-nums">
                noch offen:{" "}
                {formatCents(data.totals.fixedExpectedRemainingCents)}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--text-muted)]">
                Vermögensaufbau / Monat
              </p>
              <p className="text-xl sm:text-2xl font-semibold tabular-nums mt-1.5 text-sky-700 dark:text-sky-400">
                {formatCents(data.totals.wealthMonthlyCents)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 tabular-nums">
                Jahr: {formatCents(data.totals.wealthYearlyCents)}
              </p>
            </div>
          </div>

          {/* View Switcher + Category Filter Pills */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 self-start">
              <button
                type="button"
                onClick={() => setViewMode("categories")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  viewMode === "categories"
                    ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                <LayoutList className="h-3.5 w-3.5" />
                Nach Kategorie
              </button>
              <button
                type="button"
                onClick={() => setViewMode("calendar")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  viewMode === "calendar"
                    ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Jahresplan {data.year}
              </button>
            </div>

            {viewMode === "categories" && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setSelectedCategory("all")}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    selectedCategory === "all"
                      ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                      : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  Alle (
                  {data.totals.fixedItemCount + data.totals.wealthItemCount})
                </button>
                {data.groups.map((g) => (
                  <button
                    key={g.categoryId}
                    type="button"
                    onClick={() => setSelectedCategory(g.categoryId)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      selectedCategory === g.categoryId
                        ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: g.color }}
                    />
                    {g.categoryName} ({g.items.length})
                  </button>
                ))}
                {data.wealthGroups.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCategory("__wealth__")}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      selectedCategory === "__wealth__"
                        ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    Vermögensaufbau ({data.totals.wealthItemCount})
                  </button>
                )}
              </div>
            )}
          </div>

          {/* VIEW 1: 12-MONTH CALENDAR MATRIX */}
          {viewMode === "calendar" ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
                <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                  <span>
                    Wann welcher Fixkosten-Posten im Jahr {data.year} abgebucht
                    wird
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      Gebucht
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-amber-400" />
                      Geplant / Fällig
                    </span>
                    <span className="inline-flex items-center gap-1">
                      — Nicht fällig
                    </span>
                  </div>
                </div>
                <table className="w-full text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
                      <th className="py-2.5 px-3 text-left font-medium sticky left-0 bg-[var(--surface)] z-10 min-w-44">
                        Posten
                      </th>
                      <th className="py-2.5 px-2 text-left font-medium whitespace-nowrap">
                        Zyklus
                      </th>
                      {SHORT_MONTHS.map((mLabel, idx) => (
                        <th
                          key={mLabel}
                          className={`py-2.5 px-2 text-right font-medium whitespace-nowrap ${
                            idx + 1 === data.selectedMonthNum
                              ? "bg-teal-500/10 text-teal-700 dark:text-teal-300"
                              : ""
                          }`}
                        >
                          {mLabel}
                        </th>
                      ))}
                      <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">
                        Jahr
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {data.groups.map((group) =>
                      group.items.length === 0 ? null : (
                        <FragmentGroupRows
                          key={group.categoryId}
                          group={group}
                          selectedMonthNum={data.selectedMonthNum}
                        />
                      )
                    )}
                    <tr className="bg-[var(--surface-muted)]/70 font-semibold border-t-2 border-[var(--border)]">
                      <td className="py-3 px-3 sticky left-0 bg-[var(--surface-muted)] z-10">
                        Fixkosten gesamt
                      </td>
                      <td className="py-3 px-2 text-[var(--text-muted)] font-normal">
                        Monatssumme
                      </td>
                      {data.fixedMonthTotalsCents.map((cents, idx) => (
                        <td
                          key={idx}
                          className={`py-3 px-2 text-right whitespace-nowrap ${
                            idx + 1 === data.selectedMonthNum
                              ? "bg-teal-500/15 text-teal-800 dark:text-teal-200"
                              : ""
                          }`}
                        >
                          {compactEuro(cents)}
                        </td>
                      ))}
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        {formatCents(data.totals.fixedYearlyCents)}
                      </td>
                    </tr>
                    {data.wealthGroups.map((group) =>
                      group.items.length === 0 ? null : (
                        <FragmentGroupRows
                          key={group.categoryId}
                          group={group}
                          selectedMonthNum={data.selectedMonthNum}
                          isWealth
                        />
                      )
                    )}
                    {data.wealthGroups.length > 0 && (
                      <tr className="bg-sky-500/5 font-semibold">
                        <td className="py-3 px-3 sticky left-0 bg-[var(--surface)] z-10 text-sky-700 dark:text-sky-300">
                          Vermögensaufbau
                        </td>
                        <td className="py-3 px-2 text-[var(--text-muted)] font-normal">
                          Sparrate
                        </td>
                        {data.wealthMonthTotalsCents.map((cents, idx) => (
                          <td
                            key={idx}
                            className={`py-3 px-2 text-right whitespace-nowrap text-sky-700 dark:text-sky-300 ${
                              idx + 1 === data.selectedMonthNum
                                ? "bg-teal-500/10"
                                : ""
                            }`}
                          >
                            {compactEuro(cents)}
                          </td>
                        ))}
                        <td className="py-3 px-3 text-right whitespace-nowrap text-sky-700 dark:text-sky-300">
                          {formatCents(data.totals.wealthYearlyCents)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* VIEW 2: CATEGORY CARDS */
            <>
              {selectedCategory !== "__wealth__" && (
                <div className="space-y-4">
                  {visibleGroups.map((group) => (
                    <section
                      key={group.categoryId}
                      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden"
                    >
                      <div className="px-4 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-3 bg-[var(--surface-muted)]/40">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: group.color }}
                          />
                          <h3 className="text-sm font-semibold truncate">
                            {group.categoryName}
                          </h3>
                          <span className="text-xs text-[var(--text-muted)]">
                            {group.items.length} Posten
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 tabular-nums">
                          <div className="text-right">
                            <p className="text-sm font-semibold">
                              {formatCents(group.monthlyTotalCents)}
                              <span className="text-[11px] font-normal text-[var(--text-muted)]">
                                {" "}
                                Ø / Mo.
                              </span>
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              {formatCents(group.yearlyTotalCents)} / Jahr
                            </p>
                          </div>
                          {group.categoryId !== "__uncategorized__" && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenTransactionsForCategory(group.categoryId)
                              }
                              className="hidden sm:inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                            >
                              Buchungen
                            </button>
                          )}
                        </div>
                      </div>

                      {group.items.length === 0 ? (
                        <p className="px-4 py-5 text-xs text-[var(--text-muted)]">
                          Noch keine wiederkehrenden Buchungen in dieser
                          Kategorie.
                        </p>
                      ) : (
                        <div className="divide-y divide-[var(--border)]">
                          {group.items.map((item) => {
                            const accName = item.accountId
                              ? accountMap.get(item.accountId)
                              : undefined;
                            const isNonMonthly =
                              item.recurrenceIntervalUnit !== "months" ||
                              item.recurrenceIntervalValue !== 1;
                            const dueHint = formatDueMonthsHint(item.dueMonths);
                            return (
                              <div
                                key={item.key}
                                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--surface-muted)]/40 transition"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <MerchantAvatar
                                    merchant={item.merchant}
                                    type={item.type}
                                    categoryId={item.categoryId}
                                    accountId={item.accountId}
                                    size="sm"
                                  />
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <p className="text-sm font-medium truncate">
                                        {item.merchant}
                                      </p>
                                      <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium bg-teal-500/10 text-teal-700 dark:text-teal-300">
                                        <Repeat className="h-2.5 w-2.5" />
                                        {formatRecurrenceLabel(
                                          true,
                                          item.recurrenceIntervalValue,
                                          item.recurrenceIntervalUnit
                                        )}
                                        {dueHint ? ` (${dueHint})` : ""}
                                      </span>
                                      {item.bookedInMonth ? (
                                        <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                                          <CheckCircle2 className="h-2.5 w-2.5" />
                                          Gebucht
                                        </span>
                                      ) : item.dueInMonth &&
                                        item.occurrenceCount > 0 ? (
                                        <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                          <Clock className="h-2.5 w-2.5" />
                                          Fällig
                                        </span>
                                      ) : item.occurrenceCount > 0 ? (
                                        <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium bg-[var(--surface-muted)] text-[var(--text-muted)]">
                                          <MinusCircle className="h-2.5 w-2.5" />
                                          Nicht diesen Monat
                                        </span>
                                      ) : (
                                        <span className="rounded px-1.5 py-0.5 text-[10px] font-medium bg-[var(--surface-muted)] text-[var(--text-muted)]">
                                          Regel bereit
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs text-[var(--text-muted)] truncate tabular-nums">
                                      {accName ? `${accName} · ` : ""}
                                      {item.latestOccurredAt
                                        ? `Zuletzt: ${formatBerlinDateGroupLabel(getBerlinDateKey(item.latestOccurredAt))}`
                                        : "Noch keine Buchung erfasst"}
                                      {item.occurrenceCount > 1
                                        ? ` · ${item.occurrenceCount}× erfasst`
                                        : ""}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <div className="text-right tabular-nums">
                                    <p className="text-sm font-semibold">
                                      {item.latestAmountCents > 0
                                        ? formatCents(
                                            item.monthlyEquivalentCents,
                                            item.currency
                                          )
                                        : "—"}
                                      {item.latestAmountCents > 0 && (
                                        <span className="text-[11px] font-normal text-[var(--text-muted)]">
                                          {" "}
                                          / Mo.
                                        </span>
                                      )}
                                    </p>
                                    {isNonMonthly &&
                                      item.latestAmountCents > 0 && (
                                        <p className="text-[11px] text-[var(--text-muted)]">
                                          {formatCents(
                                            item.latestAmountCents,
                                            item.currency
                                          )}{" "}
                                          je Abbuchung
                                        </p>
                                      )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleDeactivateItem(item)
                                    }
                                    title="Als beendet / nicht mehr wiederkehrend markieren"
                                    aria-label={`${item.merchant} beenden`}
                                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:text-red-600 hover:bg-[var(--surface-muted)] transition"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  ))}
                </div>
              )}

              {/* Recurring Wealth Building Section */}
              {showWealth && data.wealthGroups.length > 0 && (
                <div className="space-y-3 pt-2">
                  <div>
                    <h3 className="text-sm font-semibold">
                      Wiederkehrender Vermögensaufbau
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      Zählt in deine Sparrate & Sparquote, nicht in die
                      Konsum-Fixkosten.
                    </p>
                  </div>
                  {data.wealthGroups.map((group) => (
                    <section
                      key={group.categoryId}
                      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden"
                    >
                      <div className="px-4 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-3 bg-sky-500/5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: group.color }}
                          />
                          <h4 className="text-sm font-semibold truncate">
                            {group.categoryName}
                          </h4>
                          <span className="text-xs text-[var(--text-muted)]">
                            {group.items.length} Posten
                          </span>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <p className="text-sm font-semibold text-sky-700 dark:text-sky-300">
                            {formatCents(group.monthlyTotalCents)}
                            <span className="text-[11px] font-normal text-[var(--text-muted)]">
                              {" "}
                              / Mo.
                            </span>
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {formatCents(group.yearlyTotalCents)} / Jahr
                          </p>
                        </div>
                      </div>

                      <div className="divide-y divide-[var(--border)]">
                        {group.items.map((item) => (
                          <div
                            key={item.key}
                            className="px-4 py-3 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <MerchantAvatar
                                merchant={item.merchant}
                                type={item.type}
                                categoryId={item.categoryId}
                                accountId={item.accountId}
                                size="sm"
                              />
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-sm font-medium truncate">
                                    {item.merchant}
                                  </p>
                                  {item.bookedInMonth ? (
                                    <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                                      <CheckCircle2 className="h-2.5 w-2.5" />
                                      Gebucht
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                      <Clock className="h-2.5 w-2.5" />
                                      Fällig
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-[var(--text-muted)] tabular-nums">
                                  {item.latestOccurredAt
                                    ? `Zuletzt: ${formatBerlinDateGroupLabel(getBerlinDateKey(item.latestOccurredAt))}`
                                    : "Noch keine Buchung erfasst"}
                                </p>
                              </div>
                            </div>
                            <p className="text-sm font-semibold tabular-nums text-sky-700 dark:text-sky-300 shrink-0">
                              {item.latestAmountCents > 0
                                ? `${formatCents(item.monthlyEquivalentCents, item.currency)} / Mo.`
                                : "—"}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      ) : null}
    </div>
  );
}

function FragmentGroupRows({
  group,
  selectedMonthNum,
  isWealth = false,
}: {
  group: RecurringCategoryGroupDTO;
  selectedMonthNum: number;
  isWealth?: boolean;
}) {
  return (
    <>
      <tr className="bg-[var(--surface-muted)]/35">
        <td
          colSpan={15}
          className="py-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
        >
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: group.color }}
            />
            {group.categoryName}
          </span>
        </td>
      </tr>
      {group.items.map((item) => {
        const yearlyTotal = item.monthSchedule.reduce(
          (sum, c) => sum + c.amountCents,
          0
        );
        return (
          <tr
            key={item.key}
            className="hover:bg-[var(--surface-muted)]/40 transition"
          >
            <td className="py-2 px-3 sticky left-0 bg-[var(--surface)] z-10">
              <div className="flex items-center gap-2 min-w-0">
                <MerchantAvatar
                  merchant={item.merchant}
                  type={item.type}
                  categoryId={item.categoryId}
                  accountId={item.accountId}
                  size="sm"
                />
                <span className="font-medium truncate max-w-36">
                  {item.merchant}
                </span>
              </div>
            </td>
            <td className="py-2 px-2 text-[var(--text-muted)] whitespace-nowrap">
              {formatRecurrenceLabel(
                true,
                item.recurrenceIntervalValue,
                item.recurrenceIntervalUnit
              )}
            </td>
            {item.monthSchedule.map((cell) => {
              const isSelected = cell.month === selectedMonthNum;
              return (
                <td
                  key={cell.month}
                  className={`py-2 px-2 text-right whitespace-nowrap ${
                    isSelected ? "bg-teal-500/10" : ""
                  } ${
                    cell.status === "booked"
                      ? isWealth
                        ? "text-sky-700 dark:text-sky-300 font-medium"
                        : "text-emerald-700 dark:text-emerald-400 font-medium"
                      : cell.status === "due"
                        ? "text-[var(--text-muted)]"
                        : "text-[var(--text-muted)]/35"
                  }`}
                >
                  {cell.status === "none" ? "—" : compactEuro(cell.amountCents)}
                </td>
              );
            })}
            <td className="py-2 px-3 text-right font-medium whitespace-nowrap">
              {yearlyTotal > 0 ? compactEuro(yearlyTotal) : "—"}
            </td>
          </tr>
        );
      })}
    </>
  );
}
