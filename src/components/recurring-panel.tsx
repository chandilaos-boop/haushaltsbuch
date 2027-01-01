"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  LayoutList,
  Pencil,
  Plus,
  Repeat,
  X,
} from "lucide-react";
import { formatCents, parseUserAmountToCents } from "@/lib/finance/money";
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
  matchPattern: string;
  activeUntilMonth: string | null;
  priceChanges: Array<{ effectiveFromMonth: string; amountCents: number }>;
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

function compactEuro(cents: number): string {
  if (cents === 0) return "—";
  const val = cents / 100;
  return val % 1 === 0
    ? `${val.toFixed(0)} €`
    : `${val.toFixed(2).replace(".", ",")} €`;
}

function getSelectedMonthAmount(
  item: RecurringItemDTO,
  selectedMonthNum: number
): number {
  if (item.bookedInMonth) return item.monthAmountCents;
  const cell = item.monthSchedule[selectedMonthNum - 1];
  if (cell && cell.amountCents > 0) return cell.amountCents;
  return item.latestAmountCents;
}

export function RecurringPanel({
  month,
  refreshTick,
  onDataChanged,
}: {
  month: string;
  refreshTick: number;
  onDataChanged: () => void;
  onOpenTransactionsForCategory?: (categoryId: string) => void;
}) {
  const [data, setData] = useState<RecurringPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"month" | "calendar">("month");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [editingItem, setEditingItem] = useState<RecurringItemDTO | null>(null);
  const [editName, setEditName] = useState("");
  const [editCategoryId, setEditCategoryId] = useState("cat_abos");
  const [editAccountId, setEditAccountId] = useState("");
  const [editIntervalValue, setEditIntervalValue] = useState("1");
  const [editIntervalUnit, setEditIntervalUnit] = useState<
    "days" | "weeks" | "months" | "years"
  >("months");
  const [editActiveUntilMonth, setEditActiveUntilMonth] = useState("");
  const [editPriceChanges, setEditPriceChanges] = useState<
    Array<{ effectiveFromMonth: string; amountCents: number }>
  >([]);
  const [newPriceMonth, setNewPriceMonth] = useState("");
  const [newPriceAmount, setNewPriceAmount] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [confirmRemoveRecurring, setConfirmRemoveRecurring] = useState(false);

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

  // Keyboard shortcut: J or Cmd+J toggles between Month view and Jahresplan
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (editingItem || showAddRule) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (
        (e.key.toLowerCase() === "j" && !e.altKey && !e.shiftKey) &&
        (!e.metaKey && !e.ctrlKey || e.metaKey || e.ctrlKey)
      ) {
        e.preventDefault();
        setViewMode((v) => (v === "month" ? "calendar" : "month"));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingItem, showAddRule]);

  function openEditModal(item: RecurringItemDTO) {
    setEditingItem(item);
    setEditName(item.merchant);
    setEditCategoryId(item.categoryId ?? "cat_abos");
    setEditAccountId(
      item.accountId && item.accountId !== "acc_other" ? item.accountId : ""
    );
    setEditIntervalValue(String(item.recurrenceIntervalValue || 1));
    setEditIntervalUnit(item.recurrenceIntervalUnit || "months");
    setEditActiveUntilMonth(item.activeUntilMonth ?? "");
    setEditPriceChanges(item.priceChanges ?? []);
    setNewPriceMonth("");
    setNewPriceAmount("");
    setConfirmRemoveRecurring(false);
  }

  function handleAddPriceChange() {
    if (!/^\d{4}-\d{2}$/.test(newPriceMonth.trim())) return;
    const cents = parseUserAmountToCents(newPriceAmount);
    if (!cents || cents <= 0) return;
    setEditPriceChanges((prev) => {
      const filtered = prev.filter(
        (p) => p.effectiveFromMonth !== newPriceMonth.trim()
      );
      return [
        ...filtered,
        { effectiveFromMonth: newPriceMonth.trim(), amountCents: cents },
      ].sort((a, b) => a.effectiveFromMonth.localeCompare(b.effectiveFromMonth));
    });
    setNewPriceMonth("");
    setNewPriceAmount("");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingItem) return;
    setEditSaving(true);
    setStatusMessage(null);
    try {
      const parsedInterval = Math.max(
        1,
        Number.parseInt(editIntervalValue, 10) || 1
      );
      const endMonth = /^\d{4}-\d{2}$/.test(editActiveUntilMonth.trim())
        ? editActiveUntilMonth.trim()
        : null;
      const res = await fetch("/api/merchant-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matchPattern: editingItem.matchPattern,
          normalizedMerchant: editName.trim() || editingItem.merchant,
          categoryId: editCategoryId,
          accountId: editAccountId || null,
          isRecurring: true,
          recurrenceIntervalValue: parsedInterval,
          recurrenceIntervalUnit: editIntervalUnit,
          activeUntilMonth: endMonth,
          priceChanges: editPriceChanges,
          applyToExisting: false,
        }),
      });
      if (res.ok) {
        setEditingItem(null);
        setStatusMessage(
          endMonth
            ? `„${editName.trim() || editingItem.merchant}“ aktualisiert (läuft bis ${endMonth}, alle bisherigen Monate bleiben unverändert).`
            : `„${editName.trim() || editingItem.merchant}“ aktualisiert.`
        );
        await load();
        onDataChanged();
      }
    } finally {
      setEditSaving(false);
    }
  }

  async function handleRemoveFromFixkosten() {
    if (!editingItem) return;
    setEditSaving(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/merchant-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matchPattern: editingItem.matchPattern,
          normalizedMerchant: editingItem.merchant,
          categoryId: editingItem.categoryId,
          isRecurring: false,
          recurrenceIntervalValue: null,
          recurrenceIntervalUnit: null,
          activeUntilMonth: null,
          applyToExisting: true,
        }),
      });
      if (res.ok) {
        const removedName = editingItem.merchant;
        setEditingItem(null);
        setStatusMessage(
          `„${removedName}“ wurde aus den Fixkosten entfernt (Buchungen bleiben als normale Ausgaben erhalten).`
        );
        await load();
        onDataChanged();
      }
    } finally {
      setEditSaving(false);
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
  const categoryMap = new Map(
    (data?.categories ?? []).map((c) => [c.id, c])
  );
  const monthLabel = formatBerlinMonthLabel(month);

  const selectedMonthNum = data?.selectedMonthNum ?? Number(month.split("-")[1]);

  // Flat list of ONLY Fixkosten due in the selected month
  const dueFixedItems = (data?.groups ?? [])
    .flatMap((g) => g.items)
    .filter((item) => item.dueInMonth)
    .sort((a, b) => {
      const amtA = getSelectedMonthAmount(a, selectedMonthNum);
      const amtB = getSelectedMonthAmount(b, selectedMonthNum);
      return amtB - amtA || a.merchant.localeCompare(b.merchant, "de");
    });

  const dueWealthItems = (data?.wealthGroups ?? [])
    .flatMap((g) => g.items)
    .filter((item) => item.dueInMonth)
    .sort((a, b) => {
      const amtA = getSelectedMonthAmount(a, selectedMonthNum);
      const amtB = getSelectedMonthAmount(b, selectedMonthNum);
      return amtB - amtA || a.merchant.localeCompare(b.merchant, "de");
    });

  const fixedPlanYearlyCents = (data?.fixedMonthTotalsCents ?? []).reduce(
    (sum, c) => sum + c,
    0
  );
  const wealthPlanYearlyCents = (data?.wealthMonthTotalsCents ?? []).reduce(
    (sum, c) => sum + c,
    0
  );

  const selectableCategories = (data?.categories ?? []).filter(
    (c) =>
      c.kind === "expense" ||
      c.kind === "debt_repayment" ||
      c.kind === "investment" ||
      c.kind === "saving"
  );

  const selectableAccounts = (data?.accounts ?? []).filter(
    (a) => a.id !== "acc_other" && a.id !== "acc_cash"
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Fixkosten & Abos</h2>
          <p className="text-xs text-[var(--text-muted)]">
            {viewMode === "month"
              ? `Alle Fixkosten, die im ${monthLabel} anfallen.`
              : `Jahresplan ${data?.year ?? ""} – wann welcher Posten abgebucht wird.`}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
            <button
              type="button"
              onClick={() => setViewMode("month")}
              title="Zwischen Monatsansicht und Jahresplan wechseln (Taste J oder ⌘J)"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition capitalize ${
                viewMode === "month"
                  ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" />
              {monthLabel}
              <kbd className="hidden sm:inline font-sans text-[10px] opacity-60">
                J
              </kbd>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              title="Zwischen Monatsansicht und Jahresplan wechseln (Taste J oder ⌘J)"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                viewMode === "calendar"
                  ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Jahresplan {data?.year ?? ""}
              <kbd className="hidden sm:inline font-sans text-[10px] opacity-60">
                J
              </kbd>
            </button>
          </div>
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
              <p className="text-xs text-[var(--text-muted)] capitalize">
                Fällig ({monthLabel})
              </p>
              <p className="text-xl sm:text-2xl font-semibold tabular-nums mt-1.5">
                {formatCents(data.totals.fixedDueThisMonthCents)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 tabular-nums">
                {dueFixedItems.length} Fixkosten in diesem Monat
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
                Ø Fixkosten / Monat
              </p>
              <p className="text-xl sm:text-2xl font-semibold tabular-nums mt-1.5">
                {formatCents(data.totals.fixedMonthlyCents)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 tabular-nums">
                Jahr: {formatCents(data.totals.fixedYearlyCents)} (
                {data.totals.fixedItemCount} Posten)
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

          {/* VIEW 1: 12-MONTH CALENDAR MATRIX (FULL WIDTH) */}
          {viewMode === "calendar" ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
              <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                <span>
                  Fixkosten-Jahresplan {data.year} – alle Zyklen und Fälligkeiten
                  auf einen Blick
                </span>
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    Grün = bereits gebucht
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-slate-400" />
                    Grau = geplant (noch nicht gebucht)
                  </span>
                  <span className="inline-flex items-center gap-1">
                    — = nicht fällig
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
                      Konto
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
                    <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">
                      Ø / Mo.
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
                        accountMap={accountMap}
                        onEdit={openEditModal}
                      />
                    )
                  )}
                  <tr className="bg-[var(--surface-muted)]/70 font-semibold border-t-2 border-[var(--border)]">
                    <td className="py-3 px-3 sticky left-0 bg-[var(--surface-muted)] z-10">
                      Fixkosten gesamt
                    </td>
                    <td className="py-3 px-2" />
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
                      {formatCents(fixedPlanYearlyCents)}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap text-[var(--text-muted)]">
                      {formatCents(Math.round(fixedPlanYearlyCents / 12))}
                    </td>
                  </tr>
                  {data.wealthGroups.map((group) =>
                    group.items.length === 0 ? null : (
                      <FragmentGroupRows
                        key={group.categoryId}
                        group={group}
                        selectedMonthNum={data.selectedMonthNum}
                        accountMap={accountMap}
                        onEdit={openEditModal}
                        isWealth
                      />
                    )
                  )}
                  {data.wealthGroups.length > 0 && (
                    <tr className="bg-sky-500/5 font-semibold">
                      <td className="py-3 px-3 sticky left-0 bg-[var(--surface)] z-10 text-sky-700 dark:text-sky-300">
                        Vermögensaufbau
                      </td>
                      <td className="py-3 px-2" />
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
                        {formatCents(wealthPlanYearlyCents)}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap text-sky-700/80 dark:text-sky-300/80">
                        {formatCents(Math.round(wealthPlanYearlyCents / 12))}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            /* VIEW 2: ONLY ITEMS DUE IN SELECTED MONTH (FLAT LIST) */
            <div className="space-y-6">
              <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
                <div className="px-4 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-3 bg-[var(--surface-muted)]/40">
                  <div>
                    <h3 className="text-sm font-semibold capitalize">
                      Fixkosten im {monthLabel}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      Nur Posten, die in diesem Monat fällig sind (
                      {dueFixedItems.length} Posten).
                    </p>
                  </div>
                  <p className="text-sm font-semibold tabular-nums">
                    {formatCents(data.totals.fixedDueThisMonthCents)}
                  </p>
                </div>

                {dueFixedItems.length === 0 ? (
                  <p className="px-4 py-6 text-xs text-[var(--text-muted)] text-center">
                    Keine Fixkosten für {monthLabel} fällig.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border)]">
                    {dueFixedItems.map((item) => {
                      const cat = item.categoryId
                        ? categoryMap.get(item.categoryId)
                        : undefined;
                      const accName = item.accountId
                        ? accountMap.get(item.accountId)
                        : undefined;
                      const displayAmount = getSelectedMonthAmount(
                        item,
                        selectedMonthNum
                      );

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
                                {cat && (
                                  <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium bg-[var(--surface-muted)] text-[var(--text-muted)]">
                                    <span
                                      className="h-1.5 w-1.5 rounded-full"
                                      style={{ backgroundColor: cat.color }}
                                    />
                                    {cat.name}
                                  </span>
                                )}
                                <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium bg-teal-500/10 text-teal-700 dark:text-teal-300">
                                  <Repeat className="h-2.5 w-2.5" />
                                  {formatRecurrenceLabel(
                                    true,
                                    item.recurrenceIntervalValue,
                                    item.recurrenceIntervalUnit
                                  )}
                                </span>
                                {item.activeUntilMonth && (
                                  <span className="rounded px-1.5 py-0.5 text-[10px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                    Endet {item.activeUntilMonth}
                                  </span>
                                )}
                                {item.priceChanges
                                  .filter((pc) => pc.effectiveFromMonth > month)
                                  .map((pc) => (
                                    <span
                                      key={pc.effectiveFromMonth}
                                      className="rounded px-1.5 py-0.5 text-[10px] font-medium bg-sky-500/10 text-sky-700 dark:text-sky-300 tabular-nums"
                                    >
                                      ab {pc.effectiveFromMonth}:{" "}
                                      {formatCents(pc.amountCents, item.currency)}
                                    </span>
                                  ))}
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
                              <p className="text-xs text-[var(--text-muted)] truncate tabular-nums">
                                {accName && item.accountId !== "acc_other" ? (
                                  <span className="font-medium text-[var(--text)]">
                                    {accName}
                                  </span>
                                ) : (
                                  <span className="font-medium text-amber-600 dark:text-amber-400">
                                    Konto offen
                                  </span>
                                )}
                                {" · "}
                                {item.latestOccurredAt
                                  ? `Zuletzt: ${formatBerlinDateGroupLabel(getBerlinDateKey(item.latestOccurredAt))}`
                                  : "Noch keine Buchung erfasst"}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <p className="text-sm font-semibold tabular-nums">
                              {displayAmount > 0
                                ? formatCents(displayAmount, item.currency)
                                : "—"}
                            </p>
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              title="Fixkosten bearbeiten (Zyklus, Endmonat, Kategorie)"
                              aria-label={`${item.merchant} bearbeiten`}
                              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-muted)] transition"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Recurring Wealth Building in Selected Month */}
              {dueWealthItems.length > 0 && (
                <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
                  <div className="px-4 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-3 bg-sky-500/5">
                    <div>
                      <h3 className="text-sm font-semibold capitalize">
                        Vermögensaufbau im {monthLabel}
                      </h3>
                      <p className="text-xs text-[var(--text-muted)]">
                        Schuldentilgung & Sparplan – zählt in die Sparrate, nicht
                        in die Konsum-Fixkosten.
                      </p>
                    </div>
                    <p className="text-sm font-semibold tabular-nums text-sky-700 dark:text-sky-300">
                      {formatCents(data.totals.wealthDueThisMonthCents)}
                    </p>
                  </div>

                  <div className="divide-y divide-[var(--border)]">
                    {dueWealthItems.map((item) => {
                      const cat = item.categoryId
                        ? categoryMap.get(item.categoryId)
                        : undefined;
                      const accName = item.accountId
                        ? accountMap.get(item.accountId)
                        : undefined;
                      const displayAmount = getSelectedMonthAmount(
                        item,
                        selectedMonthNum
                      );
                      return (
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
                                {cat && (
                                  <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium bg-[var(--surface-muted)] text-[var(--text-muted)]">
                                    <span
                                      className="h-1.5 w-1.5 rounded-full"
                                      style={{ backgroundColor: cat.color }}
                                    />
                                    {cat.name}
                                  </span>
                                )}
                                {item.activeUntilMonth && (
                                  <span className="rounded px-1.5 py-0.5 text-[10px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                    Endet {item.activeUntilMonth}
                                  </span>
                                )}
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
                                {accName && item.accountId !== "acc_other" ? (
                                  <span className="font-medium text-[var(--text)]">
                                    {accName}
                                  </span>
                                ) : (
                                  <span className="font-medium text-amber-600 dark:text-amber-400">
                                    Konto offen
                                  </span>
                                )}
                                {" · "}
                                {item.latestOccurredAt
                                  ? `Zuletzt: ${formatBerlinDateGroupLabel(getBerlinDateKey(item.latestOccurredAt))}`
                                  : "Monatliche Rate"}
                              </p>
                            </div>
                          </div>
                          <p className="text-sm font-semibold tabular-nums text-sky-700 dark:text-sky-300 shrink-0">
                            {displayAmount > 0
                              ? formatCents(displayAmount, item.currency)
                              : "—"}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}
        </>
      ) : null}

      {/* Edit Fixkosten Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Fixkosten bearbeiten</h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                aria-label="Schließen"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <label className="block space-y-1 text-xs">
                <span className="text-[var(--text-muted)]">Name</span>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs">
                  <span className="text-[var(--text-muted)]">Kategorie</span>
                  <select
                    value={editCategoryId}
                    onChange={(e) => setEditCategoryId(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
                  >
                    {selectableCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="text-[var(--text-muted)]">Abfluss-Konto</span>
                  <select
                    value={editAccountId}
                    onChange={(e) => setEditAccountId(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
                  >
                    <option value="">Konto offen</option>
                    {selectableAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="space-y-1 text-xs">
                <span className="text-[var(--text-muted)]">Zyklus</span>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={editIntervalValue}
                    onChange={(e) => setEditIntervalValue(e.target.value)}
                    className="w-20 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums"
                  />
                  <select
                    value={editIntervalUnit}
                    onChange={(e) =>
                      setEditIntervalUnit(
                        e.target.value as "days" | "weeks" | "months" | "years"
                      )
                    }
                    className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
                  >
                    <option value="months">Monat(e)</option>
                    <option value="years">Jahr(e)</option>
                    <option value="weeks">Woche(n)</option>
                    <option value="days">Tag(e)</option>
                  </select>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-3 space-y-1.5">
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-[var(--text)]">
                    Laufzeitende / Letzter Monat (optional)
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="month"
                      value={editActiveUntilMonth}
                      onChange={(e) => setEditActiveUntilMonth(e.target.value)}
                      className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm"
                    />
                    {editActiveUntilMonth && (
                      <button
                        type="button"
                        onClick={() => setEditActiveUntilMonth("")}
                        className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                      >
                        Unbefristet
                      </button>
                    )}
                  </div>
                </label>
                <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                  Alle Monate bis einschließlich Endmonat bleiben unverändert in
                  deinen Auswertungen. Ab dem Folgemonat wird der Posten nicht
                  mehr eingeplant.
                </p>
              </div>

              {/* Price Changes */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-3 space-y-2">
                <span className="block text-xs font-medium text-[var(--text)]">
                  Preisänderung ab Monat (optional)
                </span>
                {editPriceChanges.length > 0 && (
                  <div className="space-y-1">
                    {editPriceChanges.map((pc) => (
                      <div
                        key={pc.effectiveFromMonth}
                        className="flex items-center justify-between rounded-lg bg-[var(--surface)] border border-[var(--border)] px-2.5 py-1.5 text-xs tabular-nums"
                      >
                        <span>
                          Ab <strong>{pc.effectiveFromMonth}</strong>:{" "}
                          {formatCents(pc.amountCents)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditPriceChanges((prev) =>
                              prev.filter(
                                (p) =>
                                  p.effectiveFromMonth !== pc.effectiveFromMonth
                              )
                            )
                          }
                          className="text-[var(--text-muted)] hover:text-red-600"
                          aria-label="Preisänderung entfernen"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-1.5">
                  <input
                    type="month"
                    value={newPriceMonth}
                    onChange={(e) => setNewPriceMonth(e.target.value)}
                    className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="z. B. 24,99"
                    value={newPriceAmount}
                    onChange={(e) => setNewPriceAmount(e.target.value)}
                    className="w-24 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleAddPriceChange}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)]"
                  >
                    +
                  </button>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Für künftige geplante Monate ab diesem Monat gilt der neue
                  Preis; vergangene Buchungen bleiben unverändert.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-medium hover:bg-[var(--surface-muted)]"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="rounded-xl bg-teal-600 text-white px-4 py-2 text-xs font-medium hover:bg-teal-700 disabled:opacity-50"
                >
                  {editSaving ? "Speichere…" : "Speichern"}
                </button>
              </div>
            </form>

            <div className="pt-3 border-t border-[var(--border)]">
              {!confirmRemoveRecurring ? (
                <button
                  type="button"
                  onClick={() => setConfirmRemoveRecurring(true)}
                  className="text-xs text-red-600 dark:text-red-400 hover:underline"
                >
                  War gar keine Fixkosten-Buchung? Komplett aus Fixkosten entfernen…
                </button>
              ) : (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 space-y-2">
                  <p className="text-xs text-red-700 dark:text-red-300">
                    Entfernt die Fixkosten-Markierung aus <strong>allen</strong>{" "}
                    Monaten (auch rückwirkend). Die einzelnen Buchungen bleiben
                    als normale Ausgaben erhalten. Für gekündigte Verträge nutze
                    stattdessen oben <strong>Laufzeitende</strong>.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={editSaving}
                      onClick={() => void handleRemoveFromFixkosten()}
                      className="rounded-lg bg-red-600 text-white px-3 py-1.5 text-xs font-medium hover:bg-red-700 disabled:opacity-50"
                    >
                      Ja, komplett entfernen
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveRecurring(false)}
                      className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs"
                    >
                      Abbrechen
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FragmentGroupRows({
  group,
  selectedMonthNum,
  accountMap,
  onEdit,
  isWealth = false,
}: {
  group: RecurringCategoryGroupDTO;
  selectedMonthNum: number;
  accountMap: Map<string, string>;
  onEdit: (item: RecurringItemDTO) => void;
  isWealth?: boolean;
}) {
  return (
    <>
      <tr className="bg-[var(--surface-muted)]/35">
        <td
          colSpan={17}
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
      {group.items
        .filter((item) => item.occurrenceCount > 0 || item.latestAmountCents > 0)
        .map((item) => {
        const yearlyTotal = item.monthSchedule.reduce(
          (sum, c) => sum + c.amountCents,
          0
        );
        const monthlyAvg = Math.round(yearlyTotal / 12);
        const accName =
          item.accountId && item.accountId !== "acc_other"
            ? accountMap.get(item.accountId)
            : undefined;
        return (
          <tr
            key={item.key}
            className="hover:bg-[var(--surface-muted)]/40 transition"
          >
            <td className="py-2 px-3 sticky left-0 bg-[var(--surface)] z-10">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <MerchantAvatar
                    merchant={item.merchant}
                    type={item.type}
                    categoryId={item.categoryId}
                    accountId={item.accountId}
                    size="sm"
                  />
                  <span className="font-medium truncate max-w-40">
                    {item.merchant}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onEdit(item)}
                  title={`${item.merchant} bearbeiten`}
                  aria-label={`${item.merchant} bearbeiten`}
                  className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-muted)] transition shrink-0"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              </div>
            </td>
            <td className="py-2 px-2 whitespace-nowrap">
              {accName ? (
                <span className="text-[var(--text)]">{accName}</span>
              ) : (
                <span className="text-amber-600 dark:text-amber-400 font-medium">
                  Offen
                </span>
              )}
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
            <td className="py-2 px-3 text-right text-[var(--text-muted)] whitespace-nowrap">
              {monthlyAvg > 0 ? compactEuro(monthlyAvg) : "—"}
            </td>
          </tr>
        );
      })}
    </>
  );
}
