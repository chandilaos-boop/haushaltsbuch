"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { parseUserAmountToCents } from "@/lib/finance/money";
import {
  defaultCategoryIdForType,
  type TransactionType,
} from "@/lib/finance/transaction-types";
import {
  matchRecurrencePresetId,
  RECURRENCE_PRESETS,
  type RecurrenceUnit,
} from "@/lib/finance/merchant-rules";
import { CategorySelectOptions } from "./category-options";
import { ReceiptSection, type PendingReceiptFile } from "./receipt-section";
import type { AccountDTO, CategoryDTO, TransactionDTO } from "./types";

function toLocalInputValue(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
  return parts.replace(" ", "T");
}

export function TransactionModal({
  initial,
  categories,
  accounts,
  onClose,
  onSaved,
}: {
  initial?: TransactionDTO | null;
  categories: CategoryDTO[];
  accounts: AccountDTO[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = Boolean(initial);
  const [type, setType] = useState<TransactionDTO["type"]>(
    initial?.type ?? "expense"
  );
  const [amountInput, setAmountInput] = useState(
    initial ? (initial.amountCents / 100).toFixed(2).replace(".", ",") : ""
  );
  const [currency, setCurrency] = useState(initial?.currency ?? "EUR");
  const [merchant, setMerchant] = useState(initial?.merchant ?? "");
  const [occurredAt, setOccurredAt] = useState(
    toLocalInputValue(initial?.occurredAt)
  );
  const [categoryId, setCategoryId] = useState(
    initial?.categoryId ?? "cat_lebensmittel"
  );
  const [accountId, setAccountId] = useState(initial?.accountId ?? "acc_cash");
  const [status, setStatus] = useState<TransactionDTO["status"]>(
    initial?.status ?? "confirmed"
  );
  const [isRecurring, setIsRecurring] = useState<boolean>(
    initial?.isRecurring ?? false
  );
  const [intervalValue, setIntervalValue] = useState<string>(
    String(initial?.recurrenceIntervalValue ?? 1)
  );
  const [intervalUnit, setIntervalUnit] = useState<RecurrenceUnit>(
    initial?.recurrenceIntervalUnit ?? "months"
  );
  const [customCycleOpen, setCustomCycleOpen] = useState<boolean>(
    Boolean(
      initial?.isRecurring &&
        matchRecurrencePresetId(
          initial.recurrenceIntervalValue,
          initial.recurrenceIntervalUnit
        ) === "custom"
    )
  );
  const [saveMerchantRule, setSaveMerchantRule] = useState<boolean>(false);
  const [note, setNote] = useState(initial?.note ?? "");
  const [pendingReceipts, setPendingReceipts] = useState<PendingReceiptFile[]>(
    []
  );
  const [receiptsMutated, setReceiptsMutated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const amountCents = parseUserAmountToCents(amountInput);
    if (!amountCents || amountCents <= 0) {
      setError("Bitte gültigen Betrag im deutschen Format eingeben (z. B. 45,30).");
      return;
    }
    if (!merchant.trim()) {
      setError("Bitte Händler oder Beschreibung eingeben.");
      return;
    }

    setSaving(true);
    try {
      const parsedInterval = Math.max(
        1,
        Math.min(365, Number.parseInt(intervalValue, 10) || 1)
      );
      const payload = {
        occurredAt,
        amountCents,
        currency: currency.toUpperCase(),
        type,
        merchant: merchant.trim(),
        note: note.trim(),
        categoryId: categoryId || null,
        accountId: accountId || null,
        status,
        isRecurring,
        recurrenceIntervalValue: isRecurring ? parsedInterval : null,
        recurrenceIntervalUnit: isRecurring ? intervalUnit : null,
        saveMerchantRule,
      };

      const res = await fetch(
        isEdit ? `/api/transactions/${initial!.id}` : "/api/transactions",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Speichern fehlgeschlagen.");
        return;
      }

      // Upload any receipts attached while creating a new transaction
      if (!isEdit && pendingReceipts.length > 0) {
        const created = (await res.json().catch(() => null)) as {
          transaction?: { id?: string };
        } | null;
        const createdId = created?.transaction?.id;
        if (createdId) {
          for (const item of pendingReceipts) {
            const fd = new FormData();
            fd.append("file", item.file);
            await fetch(`/api/transactions/${createdId}/receipts`, {
              method: "POST",
              body: fd,
            }).catch(() => {});
            URL.revokeObjectURL(item.previewUrl);
          }
        }
      }

      onSaved();
    } catch {
      setError("Netzwerkfehler beim Speichern.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 overflow-hidden overscroll-none touch-pan-y">
      <div className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 shadow-xl max-h-[90dvh] overflow-y-auto overflow-x-hidden overscroll-x-none overscroll-y-contain touch-pan-y">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-base font-semibold">
            {isEdit ? "Buchung bearbeiten" : "Neue Buchung erfassen"}
          </h2>
          <button
            type="button"
            onClick={() => (receiptsMutated ? onSaved() : onClose())}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
            aria-label="Schließen"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 min-w-0">
          <div className="space-y-1.5">
            <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-[var(--surface-muted)] p-1">
              {(
                [
                  ["expense", "Ausgabe"],
                  ["income", "Einnahme"],
                  ["refund", "Erstattung"],
                  ["transfer", "Transfer"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setType(val);
                    const defCat = defaultCategoryIdForType(val);
                    if (defCat) setCategoryId(defCat);
                  }}
                  className={`min-w-0 truncate rounded-lg px-1 py-1.5 text-xs font-medium transition ${
                    type === val
                      ? "bg-[var(--surface)] text-[var(--text)] shadow-xs"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--surface-muted)] p-1">
              {(
                [
                  ["saving", "Sparen", type === "saving" || type === "saving_withdrawal"],
                  ["investment", "Investition", type === "investment" || type === "investment_withdrawal"],
                  ["debt_repayment", "Schuldentilgung", type === "debt_repayment"],
                ] as const
              ).map(([val, label, active]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setType(val);
                    const defCat = defaultCategoryIdForType(val);
                    if (defCat) setCategoryId(defCat);
                  }}
                  className={`min-w-0 truncate rounded-lg px-1.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-[var(--surface)] text-teal-700 dark:text-teal-300 shadow-xs"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {(type === "saving" ||
              type === "saving_withdrawal" ||
              type === "investment" ||
              type === "investment_withdrawal") && (
              <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs">
                <span className="text-[var(--text-muted)]">Richtung</span>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-muted)] p-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setType(
                        type.startsWith("saving") ? "saving" : "investment"
                      )
                    }
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      type === "saving" || type === "investment"
                        ? "bg-[var(--surface)] text-[var(--text)] shadow-xs"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    Einzahlung (+)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setType(
                        type.startsWith("saving")
                          ? "saving_withdrawal"
                          : "investment_withdrawal"
                      )
                    }
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      type === "saving_withdrawal" ||
                      type === "investment_withdrawal"
                        ? "bg-[var(--surface)] text-[var(--text)] shadow-xs"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    Entnahme (−)
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 1. Betrag (mit Währungssymbol, autoFocus für schnelle Tab-Eingabe) */}
          <div className="min-w-0">
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
              Betrag
            </label>
            <div className="relative">
              <input
                type="text"
                inputMode="decimal"
                required
                autoFocus
                placeholder="z. B. 103,00"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] pl-3 pr-10 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium text-[var(--text-muted)]">
                {currency === "EUR"
                  ? "€"
                  : currency === "USD"
                    ? "$"
                    : currency === "GBP"
                      ? "£"
                      : currency}
              </span>
            </div>
          </div>

          {/* 2. Händler */}
          <div className="min-w-0">
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
              Händler
            </label>
            <input
              type="text"
              required
              placeholder="z. B. REWE, Bäcker, Land Hessen"
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              className="w-full min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
          </div>

          {/* 3. Beschreibung */}
          <div className="min-w-0">
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
              Beschreibung (optional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="z. B. Wocheneinkauf, Geschenk, Details"
              className="w-full min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
          </div>

          {/* 4. Kategorie & 5. Datum */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Kategorie
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-teal-600"
              >
                <option value="">Unkategorisiert</option>
                <CategorySelectOptions categories={categories} />
              </select>
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Datum & Uhrzeit (Berlin)
              </label>
              <input
                type="datetime-local"
                required
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="block w-full min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-teal-600"
              />
            </div>
          </div>

          {/* 6. Konto, 7. Währung, 8. Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="min-w-0">
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Konto
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Währung
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none"
              >
                <option value="EUR">EUR (€)</option>
                <option value="USD">USD ($)</option>
                <option value="GBP">GBP (£)</option>
                <option value="CHF">CHF</option>
              </select>
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as TransactionDTO["status"])
                }
                className="w-full min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none"
              >
                <option value="confirmed">Bestätigt</option>
                <option value="pending_card">Kartenreservierung</option>
                <option value="needs_review">Prüfung offen</option>
                <option value="ignored">Ignoriert</option>
              </select>
            </div>
          </div>

          {/* Einmalig vs. Fixkosten (Wiederkehrend) */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Fixkosten & Abbuchungszyklus
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-muted)] p-0.5">
                <button
                  type="button"
                  onClick={() => setIsRecurring(false)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    !isRecurring
                      ? "bg-[var(--surface)] text-[var(--text)] shadow-xs"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  Einmalig
                </button>
                <button
                  type="button"
                  onClick={() => setIsRecurring(true)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    isRecurring
                      ? "bg-[var(--surface)] text-teal-700 dark:text-teal-300 shadow-xs"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  Fixkosten
                </button>
              </div>
            </div>

            {isRecurring && (
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap gap-1.5">
                  {RECURRENCE_PRESETS.map((preset) => {
                    const active =
                      !customCycleOpen &&
                      Number.parseInt(intervalValue, 10) === preset.value &&
                      intervalUnit === preset.unit;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setIntervalValue(String(preset.value));
                          setIntervalUnit(preset.unit);
                          setCustomCycleOpen(false);
                        }}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                          active
                            ? "border-teal-600 bg-teal-600/10 text-teal-700 dark:text-teal-300"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setCustomCycleOpen(true)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      customCycleOpen
                        ? "border-teal-600 bg-teal-600/10 text-teal-700 dark:text-teal-300"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    Individuell
                  </button>
                </div>

                {customCycleOpen && (
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs text-[var(--text-muted)]">Alle</span>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={intervalValue}
                      onChange={(e) => setIntervalValue(e.target.value)}
                      className="w-20 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs tabular-nums outline-none"
                    />
                    <select
                      value={intervalUnit}
                      onChange={(e) =>
                        setIntervalUnit(e.target.value as RecurrenceUnit)
                      }
                      className="flex-1 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs outline-none"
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

            <label className="flex items-center gap-2 text-xs text-[var(--text-muted)] pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={saveMerchantRule}
                onChange={(e) => setSaveMerchantRule(e.target.checked)}
              />
              <span>
                Als Händler-Regel speichern (Kategorie, Fixkosten & Zyklus
                künftig automatisch + rückwirkend anwenden)
              </span>
            </label>
          </div>

          <ReceiptSection
            transactionId={initial?.id ?? null}
            pendingFiles={pendingReceipts}
            onPendingFilesChange={setPendingReceipts}
            onUploadedOrDeleted={() => setReceiptsMutated(true)}
          />

          {error && (
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => (receiptsMutated ? onSaved() : onClose())}
              className="rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-medium hover:bg-[var(--surface-muted)]"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-950 px-4 py-2 text-sm font-medium hover:opacity-90 disabled:opacity-50"
            >
              {saving ? "Speichert…" : "Speichern"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
