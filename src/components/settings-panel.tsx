"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  Download,
  Upload,
  LogOut,
  Trash2,
  Sparkles,
  FileSpreadsheet,
  Plus,
} from "lucide-react";
import { parseUserAmountToCents } from "@/lib/finance/money";
import { formatBerlinDateTime } from "@/lib/finance/timezone";
import {
  formatRecurrenceLabel,
  RECURRENCE_PRESETS,
  type RecurrenceUnit,
} from "@/lib/finance/merchant-rules";
import { CategorySelectOptions } from "./category-options";
import type { CategoryDTO, ImportRunDTO, MerchantRuleDTO } from "./types";

interface ExcelSheetPreview {
  name: string;
  detected: boolean;
  headerRowNumber: number | null;
  estimatedDataRows: number;
  headers: string[];
}

export function SettingsPanel({
  month,
  currentBudgetCents,
  importRuns,
  categories,
  hasDemoData,
  onChanged,
  onLogout,
}: {
  month: string;
  currentBudgetCents: number | null;
  importRuns: ImportRunDTO[];
  categories: CategoryDTO[];
  hasDemoData: boolean;
  onChanged: () => void;
  onLogout: () => void;
}) {
  const [budgetInput, setBudgetInput] = useState(
    currentBudgetCents !== null
      ? (currentBudgetCents / 100).toFixed(2).replace(".", ",")
      : ""
  );
  const [budgetMsg, setBudgetMsg] = useState<string | null>(null);

  const [csvProvider, setCsvProvider] = useState<
    "auto" | "n26" | "comdirect" | "trade_republic" | "paypal" | "other"
  >("auto");
  const [csvOnlyCurrentMonth, setCsvOnlyCurrentMonth] = useState(true);
  const [csvMsg, setCsvMsg] = useState<string | null>(null);

  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [excelSheets, setExcelSheets] = useState<ExcelSheetPreview[]>([]);
  const [selectedSheets, setSelectedSheets] = useState<string[]>([]);
  const [excelDefaultProvider, setExcelDefaultProvider] = useState<
    "n26" | "comdirect" | "trade_republic" | "paypal" | "other"
  >("other");
  const [excelMaxMonth, setExcelMaxMonth] = useState("");
  const [excelMsg, setExcelMsg] = useState<string | null>(null);

  const [cleanupScope, setCleanupScope] = useState<"month" | "from_month">(
    "month"
  );
  const [cleanupPreview, setCleanupPreview] = useState<{
    excelTransactionCount: number;
    otherTransactionCount: number;
  } | null>(null);
  const [cleanupMsg, setCleanupMsg] = useState<string | null>(null);

  const [mdText, setMdText] = useState("");
  const [mdMsg, setMdMsg] = useState<string | null>(null);

  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const [rules, setRules] = useState<MerchantRuleDTO[]>([]);
  const [rulesExpanded, setRulesExpanded] = useState(false);
  const [rulePattern, setRulePattern] = useState("");
  const [ruleNormalizedMerchant, setRuleNormalizedMerchant] = useState("");
  const [ruleCategoryId, setRuleCategoryId] = useState("cat_lebensmittel");
  const [ruleRecurring, setRuleRecurring] = useState(false);
  const [ruleIntervalVal, setRuleIntervalVal] = useState("1");
  const [ruleIntervalUnit, setRuleIntervalUnit] =
    useState<RecurrenceUnit>("months");
  const [ruleCustomCycleOpen, setRuleCustomCycleOpen] = useState(false);
  const [ruleApplyExisting, setRuleApplyExisting] = useState(true);
  const [ruleMsg, setRuleMsg] = useState<string | null>(null);

  const loadRules = useCallback(async () => {
    const res = await fetch("/api/merchant-rules");
    if (res.ok) {
      const data = (await res.json()) as { rules: MerchantRuleDTO[] };
      setRules(data.rules);
    }
  }, []);

  const loadCleanupPreview = useCallback(async () => {
    const res = await fetch(
      `/api/import/excel/cleanup?month=${encodeURIComponent(month)}&scope=${encodeURIComponent(cleanupScope)}`
    );
    if (res.ok) {
      const data = (await res.json()) as {
        excelTransactionCount: number;
        otherTransactionCount: number;
      };
      setCleanupPreview(data);
    }
  }, [month, cleanupScope]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  useEffect(() => {
    void loadCleanupPreview();
  }, [loadCleanupPreview]);

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    if (!rulePattern.trim()) return;
    setRuleMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/merchant-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matchPattern: rulePattern.trim(),
          normalizedMerchant: ruleNormalizedMerchant.trim() || null,
          categoryId: ruleCategoryId || null,
          isRecurring: ruleRecurring,
          recurrenceIntervalValue: ruleRecurring
            ? Math.max(1, Number.parseInt(ruleIntervalVal, 10) || 1)
            : null,
          recurrenceIntervalUnit: ruleRecurring ? ruleIntervalUnit : null,
          applyToExisting: ruleApplyExisting,
        }),
      });
      const data = (await res.json()) as {
        updatedTransactionsCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setRuleMsg(data.error || "Speichern fehlgeschlagen.");
        return;
      }
      setRulePattern("");
      setRuleNormalizedMerchant("");
      setRuleMsg(
        `Regel gespeichert${
          data.updatedTransactionsCount
            ? ` (${data.updatedTransactionsCount} bestehende Buchung(en) aktualisiert)`
            : ""
        }.`
      );
      await loadRules();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteRule(id: string) {
    await fetch(`/api/merchant-rules/${id}`, { method: "DELETE" });
    await loadRules();
  }

  async function saveBudget(e: React.FormEvent) {
    e.preventDefault();
    setBudgetMsg(null);
    const trimmed = budgetInput.trim();
    const amountCents = trimmed ? parseUserAmountToCents(trimmed) : null;
    if (trimmed && (!amountCents || amountCents <= 0)) {
      setBudgetMsg("Bitte gültigen Euro-Betrag eingeben (z. B. 1.800,00).");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/budgets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, amountCents }),
      });
      if (res.ok) {
        setBudgetMsg(
          amountCents === null
            ? "Monatsbudget entfernt."
            : "Monatsbudget gespeichert."
        );
        onChanged();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleExcelSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setExcelMsg(null);
    setExcelFile(file);
    setExcelSheets([]);
    setSelectedSheets([]);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("mode", "inspect");
      const res = await fetch("/api/import/excel", { method: "POST", body: fd });
      const data = (await res.json()) as {
        sheets?: ExcelSheetPreview[];
        error?: string;
      };
      if (!res.ok) {
        setExcelMsg(data.error || "Excel-Datei konnte nicht geprüft werden.");
        setExcelFile(null);
        return;
      }
      const sheets = data.sheets ?? [];
      setExcelSheets(sheets);
      setSelectedSheets(sheets.filter((s) => s.detected).map((s) => s.name));
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }

  async function handleExcelImport() {
    if (!excelFile || selectedSheets.length === 0) return;
    setExcelMsg(null);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", excelFile);
      fd.append("mode", "import");
      fd.append("sheetNames", JSON.stringify(selectedSheets));
      fd.append("defaultProvider", excelDefaultProvider);
      if (excelMaxMonth.trim()) {
        fd.append("maxMonth", excelMaxMonth.trim());
      }
      const res = await fetch("/api/import/excel", { method: "POST", body: fd });
      const data = (await res.json()) as {
        processedSheets?: string[];
        importedRows?: number;
        skippedDuplicates?: number;
        skippedFiltered?: number;
        skippedSummaryRows?: number;
        reviewRows?: number;
        error?: string;
      };
      if (!res.ok) {
        setExcelMsg(data.error || "Excel-Import fehlgeschlagen.");
        return;
      }
      setExcelMsg(
        `Excel importiert (${(data.processedSheets ?? []).join(", ")}): ` +
          `${data.importedRows ?? 0} Buchungen neu, ` +
          `${data.skippedDuplicates ?? 0} Duplikate übersprungen` +
          (data.skippedFiltered
            ? `, ${data.skippedFiltered} nach Stichtag übersprungen`
            : "") +
          `, ${data.skippedSummaryRows ?? 0} Summenzeilen übersprungen, ` +
          `${data.reviewRows ?? 0} zur Prüfung.`
      );
      setExcelFile(null);
      setExcelSheets([]);
      setSelectedSheets([]);
      await loadCleanupPreview();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function handleExcelCleanup() {
    setCleanupMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/import/excel/cleanup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, scope: cleanupScope }),
      });
      const data = (await res.json()) as {
        deletedTransactions?: number;
        otherTransactionCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setCleanupMsg(data.error || "Aufräumen fehlgeschlagen.");
        return;
      }
      setCleanupMsg(
        `${data.deletedTransactions ?? 0} Excel-Buchung(en) entfernt. ${data.otherTransactionCount ?? 0} normale Kontobuchung(en) bleiben erhalten.`
      );
      await loadCleanupPreview();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  function toggleExcelSheet(name: string) {
    setSelectedSheets((prev) =>
      prev.includes(name) ? prev.filter((s) => s !== name) : [...prev, name]
    );
  }

  async function handleCsvFile(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setCsvMsg(null);
    setBusy(true);
    try {
      // Import PayPal CSVs first so bank-side PayPal debits (N26 / comdirect) can link against them
      const files = Array.from(fileList).sort((a, b) => {
        const aIsPp = /paypal|^pp\b/i.test(a.name) ? 0 : 1;
        const bIsPp = /paypal|^pp\b/i.test(b.name) ? 0 : 1;
        return aIsPp - bIsPp;
      });

      const summaries: string[] = [];
      let hadError = false;

      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("accountProvider", csvProvider);
        if (csvOnlyCurrentMonth) {
          fd.append("monthFilter", month);
        }

        const res = await fetch("/api/import/csv", {
          method: "POST",
          body: fd,
        });
        const data = (await res.json()) as {
          detectedProvider?: string;
          importedRows?: number;
          linkedRows?: number;
          skippedDuplicates?: number;
          skippedFiltered?: number;
          skippedIgnored?: number;
          reviewRows?: number;
          error?: string;
        };
        if (!res.ok) {
          hadError = true;
          summaries.push(`${file.name}: Fehler – ${data.error || "Import fehlgeschlagen"}`);
          continue;
        }
        const parts = [
          `${data.importedRows ?? 0} neu`,
          data.linkedRows ? `${data.linkedRows} abgeglichen/verknüpft` : null,
          data.skippedDuplicates ? `${data.skippedDuplicates} Duplikate` : null,
          data.skippedIgnored ? `${data.skippedIgnored} Gegenbuchungen ignoriert` : null,
          data.skippedFiltered ? `${data.skippedFiltered} anderer Monat` : null,
          data.reviewRows ? `${data.reviewRows} Prüfung` : null,
        ].filter(Boolean);
        summaries.push(
          `${file.name} (${data.detectedProvider ?? csvProvider}): ${parts.join(", ")}`
        );
      }

      setCsvMsg(summaries.join(" | "));
      if (!hadError || summaries.length > 1) {
        onChanged();
      }
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }

  async function handleManualMarkdownImport() {
    if (!mdText.trim()) return;
    setMdMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/import/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: mdText, sourceType: "manual_upload" }),
      });
      const data = (await res.json()) as {
        newEntries?: number;
        createdTransactions?: number;
        linkedTransactions?: number;
        reviewEntries?: number;
        ignoredEntries?: number;
        error?: string;
      };
      if (!res.ok) {
        setMdMsg(data.error || "Import fehlgeschlagen.");
        return;
      }
      setMdMsg(
        `Verarbeitet: ${data.newEntries ?? 0} neu, ${data.createdTransactions ?? 0} Buchungen, ${data.linkedTransactions ?? 0} verknüpft, ${data.reviewEntries ?? 0} Prüfung, ${data.ignoredEntries ?? 0} ignoriert.`
      );
      setMdText("");
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function toggleDemo(action: "seed" | "clear") {
    setBusy(true);
    try {
      await fetch("/api/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, month }),
      });
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function deleteAllData() {
    if (deleteConfirm !== "ALLES_LOESCHEN") return;
    setBusy(true);
    try {
      const res = await fetch("/api/data/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "ALLES_LOESCHEN" }),
      });
      if (res.ok) {
        setDeleteConfirm("");
        onChanged();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-lg font-semibold">Einstellungen & Import</h2>
        <p className="text-sm text-[var(--text-muted)]">
          Monatsbudget, Kontoauszugsabgleich, Export und Sync-Protokoll.
        </p>
      </div>

      {/* Budget */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
        <h3 className="text-sm font-semibold">Monatsbudget ({month})</h3>
        <p className="text-xs text-[var(--text-muted)]">
          Ohne festgelegtes Budget wird bewusst kein fiktiver Budgetpuffer
          angezeigt. Leer lassen zum Entfernen.
        </p>
        <form onSubmit={saveBudget} className="flex flex-wrap gap-2">
          <input
            type="text"
            inputMode="decimal"
            placeholder="z. B. 1.800,00"
            value={budgetInput}
            onChange={(e) => setBudgetInput(e.target.value)}
            className="w-44 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-950 px-4 py-2 text-sm font-medium hover:opacity-90"
          >
            Speichern
          </button>
        </form>
        {budgetMsg && (
          <p className="text-xs text-teal-600 dark:text-teal-400">{budgetMsg}</p>
        )}
      </section>

      {/* Händler-Regeln-Datenbank */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
        <button
          type="button"
          onClick={() => setRulesExpanded((v) => !v)}
          className="w-full flex items-center justify-between gap-3 text-left"
        >
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2">
              Händler-Regeln (Standardkategorie & Fixkosten)
              <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                {rules.length}
              </span>
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Lege fest, in welche Kategorie und mit welchem Zahlungsrhythmus ein
              Händler künftig automatisch verbucht wird.
            </p>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${
              rulesExpanded ? "rotate-180" : ""
            }`}
          />
        </button>

        {rulesExpanded && (
          <div className="space-y-4 pt-1">

        <form onSubmit={handleSaveRule} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              required
              placeholder="Suchbegriff (z. B. anthropic, miete)"
              value={rulePattern}
              onChange={(e) => setRulePattern(e.target.value)}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs outline-none"
            />
            <input
              type="text"
              placeholder="Anzeigename (optional, z. B. Claude)"
              value={ruleNormalizedMerchant}
              onChange={(e) => setRuleNormalizedMerchant(e.target.value)}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs outline-none"
            />
            <select
              value={ruleCategoryId}
              onChange={(e) => setRuleCategoryId(e.target.value)}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs outline-none"
            >
              <CategorySelectOptions categories={categories} />
            </select>
          </div>

          <div className="space-y-2 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={ruleRecurring}
                onChange={(e) => setRuleRecurring(e.target.checked)}
              />
              <span>Als Fixkosten markieren (Wiederkehrend)</span>
            </label>

            {ruleRecurring && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {RECURRENCE_PRESETS.map((preset) => {
                    const active =
                      !ruleCustomCycleOpen &&
                      Number.parseInt(ruleIntervalVal, 10) === preset.value &&
                      ruleIntervalUnit === preset.unit;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setRuleIntervalVal(String(preset.value));
                          setRuleIntervalUnit(preset.unit);
                          setRuleCustomCycleOpen(false);
                        }}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                          active
                            ? "border-teal-600 bg-teal-600/10 text-teal-700 dark:text-teal-300"
                            : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setRuleCustomCycleOpen(true)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      ruleCustomCycleOpen
                        ? "border-teal-600 bg-teal-600/10 text-teal-700 dark:text-teal-300"
                        : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    Individuell
                  </button>
                </div>

                {ruleCustomCycleOpen && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[var(--text-muted)]">Alle</span>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={ruleIntervalVal}
                      onChange={(e) => setRuleIntervalVal(e.target.value)}
                      className="w-16 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs tabular-nums"
                    />
                    <select
                      value={ruleIntervalUnit}
                      onChange={(e) =>
                        setRuleIntervalUnit(e.target.value as RecurrenceUnit)
                      }
                      className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs"
                    >
                      <option value="days">Tage</option>
                      <option value="weeks">Wochen</option>
                      <option value="months">Monate</option>
                      <option value="years">Jahre</option>
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={ruleApplyExisting}
                onChange={(e) => setRuleApplyExisting(e.target.checked)}
              />
              <span>Auch auf bestehende Buchungen anwenden</span>
            </label>
            <button
              type="submit"
              disabled={busy || !rulePattern.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-950 px-3.5 py-2 text-xs font-medium hover:opacity-90 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Regel speichern
            </button>
          </div>
        </form>

        {ruleMsg && (
          <p className="text-xs text-teal-600 dark:text-teal-400">{ruleMsg}</p>
        )}

        {rules.length > 0 && (
          <div className="divide-y divide-[var(--border)] text-xs border-t border-[var(--border)] pt-2">
            {rules.map((r) => {
              const cat = categories.find((c) => c.id === r.categoryId);
              return (
                <div
                  key={r.id}
                  className="py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-medium">
                      {r.matchPattern}
                    </span>
                    {r.normalizedMerchant && (
                      <span className="text-[var(--text)] ml-1.5">
                        ({r.normalizedMerchant})
                      </span>
                    )}
                    <span className="text-[var(--text-muted)] ml-2">
                      → {cat?.name ?? "Keine Kategorie"} ·{" "}
                      {formatRecurrenceLabel(
                        r.isRecurring,
                        r.recurrenceIntervalValue,
                        r.recurrenceIntervalUnit
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteRule(r.id)}
                    className="rounded-lg p-1 text-[var(--text-muted)] hover:text-red-600 hover:bg-[var(--surface-muted)]"
                    aria-label="Regel löschen"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
          </div>
        )}
      </section>

      {/* Excel Historical Data Import */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">
            Excel-Import (Jahresdaten nachtragen)
          </h3>
          <a
            href="/api/import/excel"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)]"
          >
            <Download className="h-3.5 w-3.5" />
            Excel-Vorlage (.xlsx)
          </a>
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          Importiert bestehende Jahresdaten aus einer <code>.xlsx</code>-Datei
          (einzelne oder mehrere Tabellenblätter). Erkennt Datums-, Betrags-,
          Kategorie- und Kontospalten automatisch, ignoriert Summenzeilen und
          verhindert Duplikate bei erneutem Hochladen.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={excelDefaultProvider}
            onChange={(e) =>
              setExcelDefaultProvider(
                e.target.value as
                  | "n26"
                  | "comdirect"
                  | "trade_republic"
                  | "paypal"
                  | "other"
              )
            }
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
            title="Standardkonto falls keine Kontospalte vorhanden ist"
          >
            <option value="other">Standardkonto: Sonstiges</option>
            <option value="comdirect">Standardkonto: comdirect</option>
            <option value="n26">Standardkonto: N26</option>
            <option value="trade_republic">Standardkonto: Trade Republic</option>
            <option value="paypal">Standardkonto: PayPal</option>
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <span>Bis Monat (optional):</span>
            <input
              type="month"
              value={excelMaxMonth}
              onChange={(e) => setExcelMaxMonth(e.target.value)}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
              title="Monate nach diesem Stichtag werden beim Excel-Import übersprungen (z. B. wenn ab Dezember echte Bankdaten vorliegen)"
            />
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--surface-muted)]">
            <FileSpreadsheet className="h-4 w-4" />
            Excel-Datei (.xlsx) wählen
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={handleExcelSelect}
            />
          </label>
        </div>

        {excelFile && excelSheets.length > 0 && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-3">
            <p className="text-xs font-medium">
              Datei: <span className="font-mono">{excelFile.name}</span> –
              Tabellenblätter auswählen:
            </p>
            <div className="space-y-1.5">
              {excelSheets.map((s) => (
                <label
                  key={s.name}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={!s.detected}
                      checked={selectedSheets.includes(s.name)}
                      onChange={() => toggleExcelSheet(s.name)}
                    />
                    <span className={s.detected ? "font-medium" : "text-[var(--text-muted)]"}>
                      {s.name}
                    </span>
                  </span>
                  <span className="text-[var(--text-muted)] tabular-nums">
                    {s.detected
                      ? `~${s.estimatedDataRows} Zeilen erkannt`
                      : "Keine Buchungstabelle erkannt"}
                  </span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setExcelFile(null);
                  setExcelSheets([]);
                  setSelectedSheets([]);
                }}
                className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs"
              >
                Abbrechen
              </button>
              <button
                type="button"
                disabled={busy || selectedSheets.length === 0}
                onClick={handleExcelImport}
                className="rounded-xl bg-teal-600 text-white px-3.5 py-1.5 text-xs font-medium hover:bg-teal-700 disabled:opacity-50"
              >
                {selectedSheets.length} Blatt/Blätter importieren
              </button>
            </div>
          </div>
        )}

        {excelMsg && (
          <p className="text-xs text-teal-600 dark:text-teal-400">{excelMsg}</p>
        )}

        {/* Excel-Import aufräumen (gegen Doppelbuchungen mit Bankdaten) */}
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold">
                Doppelte Excel-Import-Buchungen aufräumen
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Entfernt ausschließlich Buchungen aus dem Excel-Import. Alle
                normalen Kontobuchungen (N26, comdirect, PayPal, Trade Republic)
                bleiben unverändert erhalten.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={cleanupScope}
              onChange={(e) =>
                setCleanupScope(e.target.value as "month" | "from_month")
              }
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs"
            >
              <option value="month">Nur ausgewählter Monat ({month})</option>
              <option value="from_month">
                Ab {month} (inkl. Folgemonate)
              </option>
            </select>

            <button
              type="button"
              disabled={
                busy || !cleanupPreview || cleanupPreview.excelTransactionCount === 0
              }
              onClick={handleExcelCleanup}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 text-white px-3.5 py-1.5 text-xs font-medium hover:bg-amber-700 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {cleanupPreview
                ? `${cleanupPreview.excelTransactionCount} Excel-Buchung(en) entfernen`
                : "Prüfe…"}
            </button>
          </div>

          {cleanupPreview && (
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              Aktuell im Zeitraum: <strong>{cleanupPreview.excelTransactionCount}</strong>{" "}
              Excel-Import-Buchung(en) ·{" "}
              <strong>{cleanupPreview.otherTransactionCount}</strong> normale
              Kontobuchung(en).
            </p>
          )}

          {cleanupMsg && (
            <p className="text-xs text-teal-600 dark:text-teal-400">
              {cleanupMsg}
            </p>
          )}
        </div>
      </section>

      {/* CSV & PDF Bank Statement Import */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
        <h3 className="text-sm font-semibold">
          Monatsabgleich (CSV & Trade Republic PDF)
        </h3>
        <p className="text-xs text-[var(--text-muted)]">
          Importiere monatliche Kontoauszüge von N26, comdirect (CSV), PayPal
          (CSV) und Trade Republic (PDF) – auch mehrere Dateien gleichzeitig.
          Bestehende Push-Buchungen, PayPal-Lastschriften und Eigenüberweisungen
          werden automatisch abgeglichen.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={csvProvider}
            onChange={(e) =>
              setCsvProvider(
                e.target.value as
                  | "auto"
                  | "n26"
                  | "comdirect"
                  | "trade_republic"
                  | "paypal"
                  | "other"
              )
            }
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          >
            <option value="auto">Automatisch erkennen</option>
            <option value="n26">N26 (CSV)</option>
            <option value="comdirect">comdirect (CSV)</option>
            <option value="trade_republic">Trade Republic (PDF)</option>
            <option value="paypal">PayPal (CSV)</option>
            <option value="other">Sonstiges Konto (CSV)</option>
          </select>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 py-2 text-sm font-medium hover:bg-[var(--surface-muted)]">
            <Upload className="h-4 w-4" />
            CSV / PDF wählen
            <input
              type="file"
              multiple
              accept=".csv,.CSV,.pdf,text/csv,application/pdf"
              className="hidden"
              onChange={handleCsvFile}
            />
          </label>
        </div>
        <label className="inline-flex items-center gap-2 text-xs text-[var(--text-muted)] cursor-pointer">
          <input
            type="checkbox"
            checked={csvOnlyCurrentMonth}
            onChange={(e) => setCsvOnlyCurrentMonth(e.target.checked)}
          />
          <span>Nur ausgewählten Monat ({month}) importieren</span>
        </label>
        {csvMsg && (
          <p className="text-xs text-teal-600 dark:text-teal-400">{csvMsg}</p>
        )}
      </section>

      {/* Manual Markdown Test Import */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
        <h3 className="text-sm font-semibold">
          Markdown-Mitteilungen direkt importieren
        </h3>
        <p className="text-xs text-[var(--text-muted)]">
          Zum Testen oder für manuelle Nachimporte im Obsidian- oder
          Semikolon-Format.
        </p>
        <textarea
          rows={3}
          value={mdText}
          onChange={(e) => setMdText(e.target.value)}
          placeholder="- **19.12.2026, 18:15** (N26): Kartenzahlung – 18,90 € bei REWE bezahlt"
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs font-mono outline-none"
        />
        <button
          type="button"
          disabled={busy || !mdText.trim()}
          onClick={handleManualMarkdownImport}
          className="rounded-xl bg-teal-600 text-white px-4 py-2 text-xs font-medium hover:bg-teal-700 disabled:opacity-50"
        >
          Mitteilungen verarbeiten
        </button>
        {mdMsg && (
          <p className="text-xs text-teal-600 dark:text-teal-400">{mdMsg}</p>
        )}
      </section>

      {/* Demo Data & Export */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
        <h3 className="text-sm font-semibold">Export, Backup & Demo-Daten</h3>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/export?format=xlsx&month=${encodeURIComponent(month)}`}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 text-white px-3.5 py-2 text-xs font-medium hover:bg-teal-700"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel-Export ({month})
          </a>
          <a
            href={`/api/export?format=xlsx&year=${encodeURIComponent(month.slice(0, 4))}`}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--surface-muted)]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel-Jahresbericht ({month.slice(0, 4)})
          </a>
          <a
            href={`/api/export?format=csv&month=${encodeURIComponent(month)}`}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--surface-muted)]"
          >
            <Download className="h-3.5 w-3.5" />
            CSV-Export ({month})
          </a>
          <a
            href="/api/export?format=json"
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--surface-muted)]"
          >
            <Download className="h-3.5 w-3.5" />
            Voll-Backup (JSON)
          </a>
          {!hasDemoData ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => toggleDemo("seed")}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--surface-muted)]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Demo-Daten laden
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => toggleDemo("clear")}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-700 dark:text-amber-300"
            >
              Demo-Daten entfernen
            </button>
          )}
        </div>
      </section>

      {/* Import History */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
        <h3 className="text-sm font-semibold">Letzte Importläufe</h3>
        {importRuns.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            Noch keine Importläufe vorhanden.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border)] text-xs">
            {importRuns.map((run) => (
              <div
                key={run.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-medium">{run.sourceType}</span>
                  <span className="text-[var(--text-muted)] ml-2 tabular-nums">
                    {formatBerlinDateTime(run.startedAt)}
                  </span>
                  {run.errorMessage && (
                    <p className="text-red-600 dark:text-red-400 mt-0.5">
                      {run.errorMessage}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 tabular-nums">
                  <span
                    className={`rounded-full px-2 py-0.5 font-medium ${
                      run.status === "success"
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "bg-red-500/10 text-red-700 dark:text-red-300"
                    }`}
                  >
                    {run.status}
                  </span>
                  <span className="text-[var(--text-muted)]">
                    neu: {run.newEntries} · Buchungen: {run.createdTransactions}{" "}
                    · Prüfung: {run.reviewEntries}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Danger zone + Logout */}
      <section className="rounded-2xl border border-red-500/20 bg-[var(--surface)] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-red-700 dark:text-red-400">
          Alle Daten löschen
        </h3>
        <p className="text-xs text-[var(--text-muted)]">
          Tippe <code className="font-mono">ALLES_LOESCHEN</code>, um alle
          Buchungen, Rohmeldungen, Budgets und Importläufe unwiderruflich zu
          entfernen.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
            placeholder="ALLES_LOESCHEN"
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-mono"
          />
          <button
            type="button"
            disabled={busy || deleteConfirm !== "ALLES_LOESCHEN"}
            onClick={deleteAllData}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 text-white px-3.5 py-1.5 text-xs font-medium disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Endgültig löschen
          </button>
        </div>
      </section>

      <div className="pt-2">
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-medium hover:bg-[var(--surface-muted)]"
        >
          <LogOut className="h-4 w-4" />
          Abmelden
        </button>
      </div>
    </div>
  );
}
