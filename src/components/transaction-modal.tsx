"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { parseUserAmountToCents } from "@/lib/finance/money";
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
  const [intervalUnit, setIntervalUnit] = useState<
    "days" | "weeks" | "months" | "years"
  >(initial?.recurrenceIntervalUnit ?? "months");
  const [saveMerchantRule, setSaveMerchantRule] = useState<boolean>(false);
  const [note, setNote] = useState(initial?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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

      onSaved();
    } catch {
      setError("Netzwerkfehler beim Speichern.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-base font-semibold">
            {isEdit ? "Buchung bearbeiten" : "Neue Buchung erfassen"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
            aria-label="Schließen"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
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
                onClick={() => setType(val)}
                className={`rounded-lg py-1.5 text-xs font-medium transition ${
                  type === val
                    ? "bg-[var(--surface)] text-[var(--text)] shadow-xs"
                    : "text-[var(--text-muted)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Betrag
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                placeholder="z. B. 24,90"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Währung
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none"
              >
                <option value="EUR">EUR</option>
                <option value="USD">USD</option>
                <option value="GBP">GBP</option>
                <option value="CHF">CHF</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
              Händler / Beschreibung
            </label>
            <input
              type="text"
              required
              placeholder="z. B. REWE, Bäcker, Gehalt"
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Datum & Uhrzeit (Berlin)
              </label>
              <input
                type="datetime-local"
                required
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as TransactionDTO["status"])
                }
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none"
              >
                <option value="confirmed">Bestätigt</option>
                <option value="pending_card">Kartenreservierung</option>
                <option value="needs_review">Prüfung offen</option>
                <option value="ignored">Ignoriert</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Kategorie
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none"
              >
                <option value="">Unkategorisiert</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Konto
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Einmalig vs. Wiederkehrend (Fixkosten) */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Zahlungsrhythmus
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
                      ? "bg-[var(--surface)] text-[var(--text)] shadow-xs"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  Wiederkehrend
                </button>
              </div>
            </div>

            {isRecurring && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-[var(--text-muted)]">Alle</span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={intervalValue}
                  onChange={(e) => setIntervalValue(e.target.value)}
                  className="w-20 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs tabular-nums outline-none"
                />
                <select
                  value={intervalUnit}
                  onChange={(e) =>
                    setIntervalUnit(
                      e.target.value as "days" | "weeks" | "months" | "years"
                    )
                  }
                  className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs outline-none"
                >
                  <option value="days">Tage</option>
                  <option value="weeks">Wochen</option>
                  <option value="months">Monate</option>
                  <option value="years">Jahre</option>
                </select>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-[var(--text-muted)] pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={saveMerchantRule}
                onChange={(e) => setSaveMerchantRule(e.target.checked)}
              />
              <span>
                Als Standard-Regel für diesen Händler speichern (Kategorie &
                Rhythmus künftig automatisch)
              </span>
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
              Notiz (optional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Zusätzliche Hinweise"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none"
            />
          </div>

          {error && (
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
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
