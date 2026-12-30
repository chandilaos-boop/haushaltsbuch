"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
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
  monthAmountCents: number;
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
  items: RecurringItemDTO[];
}

interface RecurringPayload {
  month: string;
  totals: {
    fixedMonthlyCents: number;
    fixedYearlyCents: number;
    fixedBookedThisMonthCents: number;
    fixedExpectedRemainingCents: number;
    fixedItemCount: number;
    wealthMonthlyCents: number;
    wealthYearlyCents: number;
    wealthBookedThisMonthCents: number;
    wealthItemCount: number;
  };
  groups: RecurringCategoryGroupDTO[];
  wealthGroups: RecurringCategoryGroupDTO[];
  rulesCount: number;
  accounts: AccountDTO[];
  categories: CategoryDTO[];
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
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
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
      const parsedInterval = Math.max(1, Number.parseInt(intervalValue, 10) || 1);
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
            Alle wiederkehrenden Verträge, Abos und Fixkosten nach Kategorie
            ({monthLabel}).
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
                placeholder="z. B. spotify"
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
                placeholder="z. B. Spotify"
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
                Fixkosten / Monat
              </p>
              <p className="text-xl sm:text-2xl font-semibold tabular-nums mt-1.5">
                {formatCents(data.totals.fixedMonthlyCents)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 tabular-nums">
                {data.totals.fixedItemCount} aktive Posten
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--text-muted)]">
                Fixkosten / Jahr
              </p>
              <p className="text-xl sm:text-2xl font-semibold tabular-nums mt-1.5">
                {formatCents(data.totals.fixedYearlyCents)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1">
                hochgerechnet (12 Monate)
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
                noch erwartet:{" "}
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

          {/* Category Filter Pills */}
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
              Alle ({data.totals.fixedItemCount + data.totals.wealthItemCount})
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

          {/* Fixkosten Category Groups */}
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
                        {group.items.length}{" "}
                        {group.items.length === 1 ? "Posten" : "Posten"}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      <div className="text-right">
                        <p className="text-sm font-semibold">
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
                      Noch keine wiederkehrenden Buchungen in dieser Kategorie.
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
                                  </span>
                                  {item.bookedInMonth ? (
                                    <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                                      <CheckCircle2 className="h-2.5 w-2.5" />
                                      Gebucht
                                    </span>
                                  ) : item.occurrenceCount > 0 ? (
                                    <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                      <Clock className="h-2.5 w-2.5" />
                                      Offen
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
                                {isNonMonthly && item.latestAmountCents > 0 && (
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
                                onClick={() => void handleDeactivateItem(item)}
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
                                  Offen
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
      ) : null}
    </div>
  );
}
