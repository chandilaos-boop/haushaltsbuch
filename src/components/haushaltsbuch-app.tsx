"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  CalendarRange,
  List,
  Inbox,
  Settings,
  Plus,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  RefreshCw,
  WifiOff,
  Search,
  Pencil,
  Trash2,
  AlertCircle,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  Receipt,
  Repeat,
  TrendingUp,
  Bell,
  X,
  Check,
} from "lucide-react";
import { formatCents } from "@/lib/finance/money";
import {
  TRANSACTION_TYPE_LABELS,
  isWealthBuildingType,
} from "@/lib/finance/transaction-types";
import { formatRecurrenceLabel } from "@/lib/finance/merchant-rules";
import {
  formatBerlinDateGroupLabel,
  formatBerlinDateTime,
  formatBerlinMonthLabel,
  formatBerlinTime,
  getBerlinDateKey,
  getCurrentBerlinMonthKey,
} from "@/lib/finance/timezone";
import {
  applyThemeToDocument,
  resolveCurrentTheme,
  saveThemeOverrideForCurrentPeriod,
} from "@/lib/theme";
import { CategoryBreakdownList, DailySpendingChart } from "./charts";
import { MerchantAvatar } from "./merchant-avatar";
import { CategorySelectOptions } from "./category-options";
import { TransactionModal } from "./transaction-modal";
import { ReviewPanel } from "./review-panel";
import { RecurringPanel } from "./recurring-panel";
import { NetWorthPanel } from "./net-worth-panel";
import { SettingsPanel } from "./settings-panel";
import { YearlyPanel } from "./yearly-panel";
import type {
  DashboardPayload,
  RawNotificationDTO,
  TransactionDTO,
} from "./types";

type TabKey =
  | "overview"
  | "yearly"
  | "recurring"
  | "net_worth"
  | "transactions"
  | "review"
  | "settings";

const TAB_SHORTCUTS: TabKey[] = [
  "overview",
  "transactions",
  "recurring",
  "yearly",
  "net_worth",
  "review",
  "settings",
];

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function HaushaltsbuchApp() {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>("overview");
  const [month, setMonth] = useState<string>(() => getCurrentBerlinMonthKey());
  const [isDark, setIsDark] = useState(false);
  const [isOffline, setIsOffline] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [transactions, setTransactions] = useState<TransactionDTO[]>([]);
  const [reviewRaw, setReviewRaw] = useState<RawNotificationDTO[]>([]);
  const [reviewPendingTx, setReviewPendingTx] = useState<TransactionDTO[]>([]);

  const [searchQ, setSearchQ] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterAccount, setFilterAccount] = useState("");

  const [exportOpen, setExportOpen] = useState(false);
  const [exportScope, setExportScope] = useState<"month" | "year" | "range">(
    "month"
  );
  const [exportFrom, setExportFrom] = useState(() => `${getCurrentBerlinMonthKey()}-01`);
  const [exportTo, setExportTo] = useState(() => new Date().toISOString().slice(0, 10));

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionDTO | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [justRefreshed, setJustRefreshed] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [netWorthFocusTick, setNetWorthFocusTick] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const syncTheme = () => {
      const theme = resolveCurrentTheme();
      applyThemeToDocument(theme);
      setIsDark(theme === "dark");
    };
    syncTheme();
    setIsOffline(!navigator.onLine);

    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        syncTheme();
      }
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibility);
    const themeTimer = window.setInterval(syncTheme, 60_000);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(themeTimer);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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

      // Cmd+T / Ctrl+T or plain T jumps back to the current month
      if (
        e.key.toLowerCase() === "t" &&
        !e.altKey &&
        !e.shiftKey
      ) {
        e.preventDefault();
        setMonth(getCurrentBerlinMonthKey());
        return;
      }

      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setMonth((m) => shiftMonth(m, -1));
        return;
      }

      if (e.key === "ArrowRight") {
        e.preventDefault();
        setMonth((m) => shiftMonth(m, 1));
        return;
      }

      if (/^[1-7]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        e.preventDefault();
        setTab(TAB_SHORTCUTS[idx]);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const txParams = new URLSearchParams({ month });
      if (searchQ.trim()) txParams.set("q", searchQ.trim());
      if (filterType) txParams.set("type", filterType);
      if (filterCategory) txParams.set("categoryId", filterCategory);
      if (filterAccount) txParams.set("accountId", filterAccount);

      const [dashRes, txRes, revRes] = await Promise.all([
        fetch(`/api/dashboard?month=${encodeURIComponent(month)}`, {
          cache: "no-store",
        }),
        fetch(`/api/transactions?${txParams.toString()}`, {
          cache: "no-store",
        }),
        fetch("/api/review", { cache: "no-store" }),
      ]);

      if (dashRes.status === 401 || txRes.status === 401 || revRes.status === 401) {
        router.replace("/login");
        return;
      }

      if (!dashRes.ok || !txRes.ok || !revRes.ok) {
        const failed: string[] = [];
        if (!dashRes.ok) failed.push(`Dashboard: ${dashRes.status}`);
        if (!txRes.ok) failed.push(`Buchungen: ${txRes.status}`);
        if (!revRes.ok) failed.push(`Prüfliste: ${revRes.status}`);
        setLoadError(`Daten konnten nicht geladen werden (${failed.join(", ")}).`);
        return;
      }

      const [dashData, txData, revData] = (await Promise.all([
        dashRes.json(),
        txRes.json(),
        revRes.json(),
      ])) as [
        DashboardPayload,
        { transactions: TransactionDTO[] },
        {
          rawNotifications: RawNotificationDTO[];
          pendingTransactions: TransactionDTO[];
        },
      ];

      setDashboard(dashData);
      setTransactions(txData.transactions);
      setReviewRaw(revData.rawNotifications);
      setReviewPendingTx(revData.pendingTransactions);
    } catch {
      setLoadError("Offline oder Server nicht erreichbar.");
    } finally {
      setLoading(false);
    }
  }, [month, searchQ, filterType, filterCategory, filterAccount, router]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  async function handleManualRefresh() {
    if (refreshing) return;
    setRefreshing(true);
    setJustRefreshed(false);
    setRefreshTick((t) => t + 1);
    try {
      await fetchAll();
      setJustRefreshed(true);
      window.setTimeout(() => setJustRefreshed(false), 1800);
    } finally {
      setRefreshing(false);
    }
  }

  function toggleTheme() {
    const nextTheme = isDark ? "light" : "dark";
    setIsDark(nextTheme === "dark");
    applyThemeToDocument(nextTheme);
    saveThemeOverrideForCurrentPeriod(nextTheme);
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  async function handleDeleteTx(id: string) {
    setDeletingId(id);
    setLoadError(null);
    try {
      const res = await fetch(`/api/transactions/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Buchung konnte nicht gelöscht werden.");
      }
      setConfirmDeleteId(null);
      await fetchAll();
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : "Buchung konnte nicht gelöscht werden."
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function clearDemoData() {
    await fetch("/api/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "clear" }),
    });
    void fetchAll();
  }

  const summary = dashboard?.summary;
  const openReviewTotal =
    (dashboard?.openRawReviewCount ?? 0) + reviewPendingTx.length;

  const categoryMap = new Map(
    (dashboard?.categories ?? []).map((c) => [c.id, c])
  );
  const accountMap = new Map(
    (dashboard?.accounts ?? []).map((a) => [a.id, a])
  );

  const netWorthReminder = dashboard?.netWorthReminder;

  const navItems: Array<{
    key: TabKey;
    label: string;
    mobileLabel?: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { key: "overview", label: "Monat", icon: LayoutDashboard },
    { key: "transactions", label: "Buchungen", icon: List },
    { key: "recurring", label: "Fixkosten", icon: Repeat },
    { key: "yearly", label: "Jahr", icon: CalendarRange },
    {
      key: "net_worth",
      label: "Vermögensbilanz",
      mobileLabel: "Bilanz",
      icon: TrendingUp,
      badge: netWorthReminder?.isDue ? 1 : undefined,
    },
    {
      key: "review",
      label: "Prüfliste",
      icon: Inbox,
      badge: openReviewTotal > 0 ? openReviewTotal : undefined,
    },
    { key: "settings", label: "Mehr", icon: Settings },
  ];

  const budgetPct =
    summary && summary.budgetCents && summary.budgetCents > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              (summary.budgetRelevantNetExpenseCents / summary.budgetCents) *
                100
            )
          )
        )
      : null;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[var(--border)] bg-[var(--surface)] px-4 py-6">
        <div className="px-2 mb-8">
          <h1 className="text-base font-semibold tracking-tight">
            Haushaltsbuch
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Privat · Europe/Berlin
          </p>
        </div>

        <nav className="space-y-1 flex-1">
          {navItems.map((item, idx) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                title={`${item.label} (⌘${idx + 1})`}
                className={`w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                    : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                <span className="flex items-center gap-1.5">
                  {item.badge !== undefined && (
                    <span className="rounded-full bg-amber-500 text-white px-2 py-0.5 text-[10px] font-semibold">
                      {item.badge}
                    </span>
                  )}
                  <kbd
                    className={`font-sans text-[11px] tabular-nums ${
                      active
                        ? "text-white/60 dark:text-zinc-950/60"
                        : "text-[var(--text-muted)]/60"
                    }`}
                  >
                    ⌘{idx + 1}
                  </kbd>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-[var(--border)] space-y-2">
          <button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setModalOpen(true);
            }}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 text-white py-2.5 text-sm font-medium hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            Buchung erfassen
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 pb-24 lg:pb-10">
        {/* Top Bar */}
        <header className="fixed top-0 inset-x-0 lg:sticky lg:inset-x-auto z-30 border-b border-[var(--border)] bg-[var(--bg)] px-3 sm:px-6 pt-[calc(env(safe-area-inset-top)+0.85rem)] pb-3">
          <div className="max-w-[1680px] mx-auto flex items-center justify-between gap-2">
            {/* Month Switcher */}
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => setMonth((m) => shiftMonth(m, -1))}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1.5 lg:px-2 hover:bg-[var(--surface-muted)] shrink-0"
                aria-label="Vorheriger Monat"
                title="Vorheriger Monat (⌘←)"
              >
                <ChevronLeft className="h-4 w-4" />
                <kbd className="hidden lg:inline font-sans text-[11px] text-[var(--text-muted)]/60">
                  ⌘←
                </kbd>
              </button>
              <span className="min-w-28 sm:min-w-36 text-center text-xs sm:text-sm font-semibold capitalize truncate">
                {formatBerlinMonthLabel(month)}
              </span>
              <button
                type="button"
                onClick={() => setMonth((m) => shiftMonth(m, 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1.5 lg:px-2 hover:bg-[var(--surface-muted)] shrink-0"
                aria-label="Nächster Monat"
                title="Nächster Monat (⌘→)"
              >
                <kbd className="hidden lg:inline font-sans text-[11px] text-[var(--text-muted)]/60">
                  ⌘→
                </kbd>
                <ChevronRight className="h-4 w-4" />
              </button>
              {month !== getCurrentBerlinMonthKey() && (
                <button
                  type="button"
                  onClick={() => setMonth(getCurrentBerlinMonthKey())}
                  title="Zum aktuellen Monat (⌘T oder T)"
                  className="inline-flex items-center gap-1 rounded-lg border border-teal-500/40 bg-teal-500/10 px-2 py-1 text-xs font-medium text-teal-700 dark:text-teal-300 hover:bg-teal-500/20 shrink-0"
                >
                  Heute
                  <kbd className="hidden lg:inline font-sans text-[10px] opacity-70">
                    ⌘T
                  </kbd>
                </button>
              )}
            </div>

            {/* Right Controls: Sync status + Refresh + Theme + Mobile Add */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs text-[var(--text-muted)]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isOffline
                      ? "bg-red-500"
                      : dashboard?.latestSync?.status === "failed"
                        ? "bg-red-500"
                        : dashboard?.latestSync
                          ? "bg-emerald-500"
                          : "bg-slate-400"
                  }`}
                />
                {dashboard?.latestSync ? (
                  <span className="tabular-nums">
                    Import: {formatBerlinDateTime(dashboard.latestSync.startedAt)}
                  </span>
                ) : (
                  <span>Noch kein Import</span>
                )}
              </div>

              <button
                type="button"
                disabled={refreshing}
                onClick={() => void handleManualRefresh()}
                className={`rounded-lg border p-2 transition ${
                  justRefreshed
                    ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]"
                }`}
                aria-label="Aktualisieren"
              >
                {justRefreshed ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <RefreshCw
                    className={`h-4 w-4 ${loading || refreshing ? "animate-spin" : ""}`}
                  />
                )}
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 hover:bg-[var(--surface-muted)]"
                aria-label="Hell-/Dunkelmodus wechseln"
              >
                {isDark ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingTx(null);
                  setModalOpen(true);
                }}
                className="lg:hidden inline-flex items-center gap-1 rounded-lg bg-teal-600 text-white px-3 py-2 text-xs font-medium"
              >
                <Plus className="h-3.5 w-3.5" />
                Neu
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-[1680px] mx-auto px-4 sm:px-6 pt-[calc(env(safe-area-inset-top)+5.25rem)] pb-6 lg:py-6 space-y-6">
          {/* Offline Banner */}
          {isOffline && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0" />
              Du bist aktuell offline. Finanzdaten werden aus Sicherheitsgründen
              nicht im Browser-Cache gespeichert.
            </div>
          )}

          {/* Demo Data Banner */}
          {summary?.hasDemoData && (
            <div className="rounded-2xl border border-indigo-500/40 bg-indigo-500/10 px-4 py-3 text-xs text-indigo-900 dark:text-indigo-200 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>DEMO-DATEN AKTIV:</strong> Dieser Monat enthält
                Beispielbuchungen zur Vorschau.
              </span>
              <button
                type="button"
                onClick={clearDemoData}
                className="rounded-lg bg-indigo-600 text-white px-3 py-1 font-medium hover:bg-indigo-700"
              >
                Demo-Daten entfernen
              </button>
            </div>
          )}

          {loadError && (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {loadError}
            </div>
          )}

          {netWorthReminder?.isDue && tab !== "net_worth" && (
            <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
              <span className="flex items-center gap-2">
                <Bell className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  <strong>Vermögensbilanz ({formatBerlinMonthLabel(netWorthReminder.targetMonth)}):</strong>{" "}
                  Monatsendstände für Depot, Immobiliensparkonto, Konten, Bargeld und Schulden eintragen.
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setTab("net_worth");
                  setNetWorthFocusTick((n) => n + 1);
                }}
                className="rounded-lg bg-amber-600 text-white px-3 py-1.5 font-medium hover:bg-amber-700 shrink-0"
              >
                Jetzt eintragen
              </button>
            </div>
          )}

          {/* TAB: OVERVIEW */}
          {tab === "overview" && summary && (
            <div className="space-y-6">
              {/* Mobile Sync info */}
              <div className="sm:hidden flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>
                  {justRefreshed
                    ? "Ansicht aktualisiert"
                    : dashboard?.latestSync
                      ? `Letzter Import: ${formatBerlinDateTime(dashboard.latestSync.startedAt)}`
                      : "Noch kein automatischer Import"}
                </span>
                {openReviewTotal > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab("review")}
                    className="text-amber-600 dark:text-amber-400 font-medium"
                  >
                    {openReviewTotal} Prüffälle
                  </button>
                )}
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    Einnahmen
                  </p>
                  <p className="text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums mt-2 text-emerald-700 dark:text-emerald-400">
                    {formatCents(summary.incomeCents)}
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    Nettoausgaben
                  </p>
                  <p className="text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums mt-2">
                    {formatCents(summary.netExpenseCents)}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1 tabular-nums">
                    Fix: {formatCents(summary.recurringExpenseCents)} · Einmalig:{" "}
                    {formatCents(summary.oneTimeExpenseCents)}
                    {summary.refundCents > 0
                      ? ` · Erstattungen: ${formatCents(summary.refundCents)}`
                      : ""}
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    Überschuss
                  </p>
                  <p
                    className={`text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums mt-2 ${
                      summary.surplusCents >= 0
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {formatCents(summary.surplusCents, "EUR", {
                      showSign: true,
                    })}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1">
                    Einnahmen minus Nettoausgaben
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    Budgetpuffer
                  </p>
                  {summary.budgetRemainingCents !== null &&
                  summary.budgetCents !== null ? (
                    <>
                      <p
                        className={`text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums mt-2 ${
                          summary.budgetRemainingCents >= 0
                            ? "text-teal-700 dark:text-teal-400"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {formatCents(summary.budgetRemainingCents)}
                      </p>
                      <div className="mt-2.5 space-y-1">
                        <div className="h-1.5 w-full rounded-full bg-[var(--surface-muted)] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              summary.budgetRemainingCents < 0
                                ? "bg-red-500"
                                : "bg-teal-600 dark:bg-teal-400"
                            }`}
                            style={{ width: `${budgetPct ?? 0}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          von {formatCents(summary.budgetCents)} Budget (
                          {budgetPct}%)
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="mt-2">
                      <p className="text-sm font-medium text-[var(--text-muted)]">
                        Kein Budget festgelegt
                      </p>
                      <button
                        type="button"
                        onClick={() => setTab("settings")}
                        className="text-xs text-teal-600 dark:text-teal-400 font-medium mt-1 hover:underline"
                      >
                        Monatsbudget festlegen →
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Vermögensaufbau / Sparrate (separat von Konsumausgaben & Budget) */}
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm font-semibold">
                      Vermögensaufbau & Sparrate
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Zählt nicht als Ausgabe und nicht ins Monatsbudget.
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <span
                      className={`text-lg sm:text-xl font-semibold ${
                        summary.wealthBuildingCents >= 0
                          ? "text-teal-700 dark:text-teal-400"
                          : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {formatCents(summary.wealthBuildingCents, "EUR", {
                        showSign: true,
                      })}
                    </span>
                    {summary.savingsRatePct !== null && (
                      <span className="ml-2 rounded-full bg-teal-500/10 px-2 py-0.5 text-xs font-medium text-teal-700 dark:text-teal-300">
                        {summary.savingsRatePct.toFixed(1).replace(".", ",")} %
                        Sparquote
                      </span>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
                  <div className="rounded-xl bg-[var(--bg)] border border-[var(--border)] px-3.5 py-2.5 flex items-center justify-between">
                    <span className="text-[var(--text-muted)]">Sparen (netto)</span>
                    <span className="font-semibold">
                      {formatCents(summary.savingNetCents, "EUR", {
                        showSign: summary.savingNetCents !== 0,
                      })}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[var(--bg)] border border-[var(--border)] px-3.5 py-2.5 flex items-center justify-between">
                    <span className="text-[var(--text-muted)]">
                      Investitionen (netto)
                    </span>
                    <span className="font-semibold">
                      {formatCents(summary.investmentNetCents, "EUR", {
                        showSign: summary.investmentNetCents !== 0,
                      })}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[var(--bg)] border border-[var(--border)] px-3.5 py-2.5 flex items-center justify-between">
                    <span className="text-[var(--text-muted)]">
                      Schuldentilgung
                    </span>
                    <span className="font-semibold">
                      {formatCents(summary.debtRepaymentCents)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Foreign currencies block (only when present) */}
              {summary.foreignCurrencies.length > 0 && (
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
                    Fremdwährungen (separat, ohne Umrechnung)
                  </h3>
                  <div className="flex flex-wrap gap-4 text-sm tabular-nums">
                    {summary.foreignCurrencies.map((fc) => (
                      <div key={fc.currency}>
                        <span className="font-semibold">{fc.currency}:</span>{" "}
                        <span>
                          Nettoausgaben{" "}
                          {formatCents(fc.netExpenseCents, fc.currency)}
                        </span>
                        {fc.incomeCents > 0 && (
                          <span className="text-[var(--text-muted)]">
                            {" "}
                            · Einnahmen{" "}
                            {formatCents(fc.incomeCents, fc.currency)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Charts Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
                <div className="lg:col-span-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <h3 className="text-sm font-semibold mb-4">
                    Ausgabenverlauf im Monat
                  </h3>
                  <DailySpendingChart
                    data={summary.dailyExpenses}
                    budgetCents={summary.budgetCents}
                  />
                </div>
                <div className="lg:col-span-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <h3 className="text-sm font-semibold mb-4">Kategorien</h3>
                  <CategoryBreakdownList items={summary.byCategory} />
                </div>
              </div>

              {/* Status footer */}
              <div className="flex flex-wrap gap-4 text-xs text-[var(--text-muted)]">
                <span>
                  Interne Transfers (ausgeschlossen): {summary.transferCount}
                </span>
                <span>Kartenreservierungen: {summary.pendingCardCount}</span>
                <span>Offene Prüffälle: {openReviewTotal}</span>
              </div>
            </div>
          )}

          {/* TAB: YEARLY */}
          {tab === "yearly" && (
            <YearlyPanel
              key={refreshTick}
              initialYear={Number.parseInt(month.slice(0, 4), 10) || 2026}
              onSelectMonth={(mKey) => {
                setMonth(mKey);
                setTab("overview");
              }}
            />
          )}

          {/* TAB: TRANSACTIONS */}
          {tab === "transactions" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-52">
                  <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="search"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="Händler oder Notiz durchsuchen…"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 py-2 text-sm outline-none"
                  />
                </div>
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
                >
                  <option value="">Alle Typen</option>
                  <option value="expense">Ausgabe</option>
                  <option value="income">Einnahme</option>
                  <option value="refund">Erstattung</option>
                  <option value="saving">Sparen</option>
                  <option value="saving_withdrawal">Spar-Entnahme</option>
                  <option value="investment">Investition</option>
                  <option value="investment_withdrawal">Depot-Entnahme</option>
                  <option value="debt_repayment">Schuldentilgung</option>
                  <option value="transfer">Transfer</option>
                </select>
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
                >
                  <option value="">Alle Kategorien</option>
                  <CategorySelectOptions
                    categories={dashboard?.categories ?? []}
                  />
                </select>
                <select
                  value={filterAccount}
                  onChange={(e) => setFilterAccount(e.target.value)}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
                >
                  <option value="">Alle Konten</option>
                  {(dashboard?.accounts ?? []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setExportOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                    exportOpen
                      ? "border-teal-600 bg-teal-600 text-white"
                      : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]"
                  }`}
                >
                  <Download className="h-3.5 w-3.5" />
                  Export
                </button>
              </div>

              {exportOpen && (() => {
                const selectedYear = month.slice(0, 4);
                const buildExportUrl = (fmt: "csv" | "xlsx" | "print") => {
                  const p = new URLSearchParams({ format: fmt });
                  if (exportScope === "month") p.set("month", month);
                  else if (exportScope === "year") p.set("year", selectedYear);
                  else {
                    if (exportFrom) p.set("from", exportFrom);
                    if (exportTo) p.set("to", exportTo);
                  }
                  return `/api/export?${p.toString()}`;
                };
                return (
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-[var(--text-muted)]">
                        Zeitraum:
                      </span>
                      <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/50 p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setExportScope("month")}
                          className={`rounded-lg px-2.5 py-1 font-medium capitalize ${
                            exportScope === "month"
                              ? "bg-[var(--surface)] shadow-xs text-[var(--text)]"
                              : "text-[var(--text-muted)]"
                          }`}
                        >
                          {formatBerlinMonthLabel(month)}
                        </button>
                        <button
                          type="button"
                          onClick={() => setExportScope("year")}
                          className={`rounded-lg px-2.5 py-1 font-medium ${
                            exportScope === "year"
                              ? "bg-[var(--surface)] shadow-xs text-[var(--text)]"
                              : "text-[var(--text-muted)]"
                          }`}
                        >
                          Ganzes Jahr {selectedYear}
                        </button>
                        <button
                          type="button"
                          onClick={() => setExportScope("range")}
                          className={`rounded-lg px-2.5 py-1 font-medium ${
                            exportScope === "range"
                              ? "bg-[var(--surface)] shadow-xs text-[var(--text)]"
                              : "text-[var(--text-muted)]"
                          }`}
                        >
                          Zeitraum
                        </button>
                      </div>
                      {exportScope === "range" && (
                        <div className="flex items-center gap-1.5 text-xs">
                          <input
                            type="date"
                            value={exportFrom}
                            onChange={(e) => setExportFrom(e.target.value)}
                            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs"
                          />
                          <span className="text-[var(--text-muted)]">bis</span>
                          <input
                            type="date"
                            value={exportTo}
                            onChange={(e) => setExportTo(e.target.value)}
                            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs"
                          />
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <a
                        href={buildExportUrl("print")}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)]"
                      >
                        <Printer className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                        PDF
                      </a>
                      <a
                        href={buildExportUrl("csv")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)]"
                      >
                        <FileText className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                        CSV
                      </a>
                      <a
                        href={buildExportUrl("xlsx")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)]"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                        Excel (.xlsx)
                      </a>
                    </div>
                  </div>
                );
              })()}

              {transactions.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
                  <p className="p-8 text-center text-sm text-[var(--text-muted)]">
                    Keine Buchungen für diese Auswahl gefunden.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {(() => {
                    const groups: Array<{
                      dateKey: string;
                      items: TransactionDTO[];
                    }> = [];
                    for (const tx of transactions) {
                      const key = getBerlinDateKey(tx.occurredAt);
                      const last = groups[groups.length - 1];
                      if (last && last.dateKey === key) {
                        last.items.push(tx);
                      } else {
                        groups.push({ dateKey: key, items: [tx] });
                      }
                    }

                    return groups.map((group) => (
                      <section key={group.dateKey} className="space-y-2">
                        <h3 className="px-1 text-xs font-semibold tracking-tight text-[var(--text-muted)]">
                          {formatBerlinDateGroupLabel(group.dateKey)}
                        </h3>
                        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)]">
                          {group.items.map((tx) => {
                            const cat = tx.categoryId
                              ? categoryMap.get(tx.categoryId)
                              : undefined;
                            const acc = tx.accountId
                              ? accountMap.get(tx.accountId)
                              : undefined;
                            const isPositive =
                              tx.type === "income" ||
                              tx.type === "refund" ||
                              tx.type === "saving_withdrawal" ||
                              tx.type === "investment_withdrawal";
                            const isWealth = isWealthBuildingType(tx.type);
                            const signedCents =
                              tx.type === "expense" ||
                              tx.type === "saving" ||
                              tx.type === "investment" ||
                              tx.type === "debt_repayment"
                                ? -tx.amountCents
                                : tx.amountCents;

                            return (
                              <div
                                key={tx.id}
                                className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[var(--surface-muted)]/50 transition"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <MerchantAvatar
                                    merchant={tx.merchant}
                                    type={tx.type}
                                    categoryId={tx.categoryId}
                                    accountId={tx.accountId}
                                    categoryColor={cat?.color}
                                  />
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <p className="text-sm font-medium truncate">
                                        {tx.merchant}
                                      </p>
                                      {tx.isDemo && (
                                        <span className="rounded px-1.5 py-0.5 text-[10px] font-medium bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
                                          DEMO
                                        </span>
                                      )}
                                      {tx.isRecurring && (
                                        <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium bg-teal-500/10 text-teal-700 dark:text-teal-300">
                                          <Repeat className="h-2.5 w-2.5" />
                                          {formatRecurrenceLabel(
                                            tx.isRecurring,
                                            tx.recurrenceIntervalValue,
                                            tx.recurrenceIntervalUnit
                                          )}
                                        </span>
                                      )}
                                      {tx.type === "transfer" && (
                                        <span className="rounded px-1.5 py-0.5 text-[10px] font-medium bg-[var(--surface-muted)] text-[var(--text-muted)]">
                                          Transfer
                                        </span>
                                      )}
                                      {isWealth && (
                                        <span className="rounded px-1.5 py-0.5 text-[10px] font-medium bg-sky-500/10 text-sky-700 dark:text-sky-300">
                                          {TRANSACTION_TYPE_LABELS[tx.type]}
                                        </span>
                                      )}
                                      {tx.type === "refund" && (
                                        <span className="rounded px-1.5 py-0.5 text-[10px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                                          Erstattung
                                        </span>
                                      )}
                                      {tx.status === "pending_card" && (
                                        <span className="rounded px-1.5 py-0.5 text-[10px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                          Vorgemerkt
                                        </span>
                                      )}
                                      {(tx.receiptCount ?? 0) > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingTx(tx);
                                            setModalOpen(true);
                                          }}
                                          title="Beleg ansehen"
                                          className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition"
                                        >
                                          <Receipt className="h-2.5 w-2.5" />
                                          {tx.receiptCount === 1
                                            ? "Beleg"
                                            : `${tx.receiptCount} Belege`}
                                        </button>
                                      )}
                                    </div>
                                    <p className="text-xs text-[var(--text-muted)] truncate tabular-nums">
                                      {cat?.name ?? "Unkategorisiert"} ·{" "}
                                      {acc?.name ?? "Konto"} ·{" "}
                                      {formatBerlinTime(tx.occurredAt)}
                                      {tx.note ? ` · ${tx.note}` : ""}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span
                                    className={`text-sm font-semibold tabular-nums ${
                                      tx.type === "transfer"
                                        ? "text-[var(--text-muted)]"
                                        : isWealth
                                          ? "text-sky-700 dark:text-sky-300"
                                          : isPositive
                                            ? "text-emerald-700 dark:text-emerald-400"
                                            : ""
                                    }`}
                                  >
                                    {tx.type === "transfer"
                                      ? formatCents(tx.amountCents, tx.currency)
                                      : formatCents(signedCents, tx.currency, {
                                          showSign: true,
                                        })}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingTx(tx);
                                      setModalOpen(true);
                                    }}
                                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                                    aria-label="Bearbeiten"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  {confirmDeleteId === tx.id ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={deletingId === tx.id}
                                        onClick={() => void handleDeleteTx(tx.id)}
                                        className="rounded-lg bg-red-600 px-2 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                                      >
                                        {deletingId === tx.id ? "…" : "Löschen"}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={deletingId === tx.id}
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                                        aria-label="Abbrechen"
                                      >
                                        <X className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(tx.id)}
                                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:text-red-600 hover:bg-[var(--surface-muted)]"
                                      aria-label="Löschen"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    ));
                  })()}
                </div>
              )}
            </div>
          )}

          {/* TAB: REVIEW */}
          {tab === "recurring" && (
            <RecurringPanel
              month={month}
              refreshTick={refreshTick}
              onDataChanged={() => void fetchAll()}
              onOpenTransactionsForCategory={(catId) => {
                setFilterCategory(catId);
                setTab("transactions");
              }}
            />
          )}

          {tab === "net_worth" && (
            <NetWorthPanel
              month={month}
              onMonthChange={setMonth}
              refreshTick={refreshTick}
              focusFormTick={netWorthFocusTick}
              onChanged={() => void fetchAll()}
            />
          )}

          {tab === "review" && (
            <ReviewPanel
              rawNotifications={reviewRaw}
              pendingTransactions={reviewPendingTx}
              categories={dashboard?.categories ?? []}
              accounts={dashboard?.accounts ?? []}
              onChanged={() => void fetchAll()}
            />
          )}

          {/* TAB: SETTINGS */}
          {tab === "settings" && (
            <SettingsPanel
              month={month}
              currentBudgetCents={summary?.budgetCents ?? null}
              importRuns={dashboard?.recentImportRuns ?? []}
              categories={dashboard?.categories ?? []}
              hasDemoData={Boolean(summary?.hasDemoData)}
              onChanged={() => void fetchAll()}
              onLogout={() => void handleLogout()}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-7">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`relative flex flex-col items-center justify-center py-2.5 text-[10px] font-medium ${
                  active
                    ? "text-teal-600 dark:text-teal-400"
                    : "text-[var(--text-muted)]"
                }`}
              >
                <Icon className="h-5 w-5 mb-0.5" />
                <span className="truncate max-w-full px-0.5">
                  {item.mobileLabel ?? item.label}
                </span>
                {item.badge !== undefined && (
                  <span className="absolute top-1.5 right-1.5 rounded-full bg-amber-500 text-white px-1.5 text-[9px] font-bold">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Transaction Create/Edit Modal */}
      {modalOpen && (
        <TransactionModal
          initial={editingTx}
          categories={dashboard?.categories ?? []}
          accounts={dashboard?.accounts ?? []}
          onClose={() => {
            setModalOpen(false);
            setEditingTx(null);
          }}
          onSaved={() => {
            setModalOpen(false);
            setEditingTx(null);
            void fetchAll();
          }}
        />
      )}
    </div>
  );
}
