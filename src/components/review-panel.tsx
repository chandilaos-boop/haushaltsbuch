"use client";

import { useState } from "react";
import { Check, AlertTriangle, Trash2 } from "lucide-react";
import { formatCents, parseUserAmountToCents } from "@/lib/finance/money";
import { formatBerlinDateTime } from "@/lib/finance/timezone";
import {
  defaultCategoryIdForType,
  type TransactionType,
} from "@/lib/finance/transaction-types";
import { CategorySelectOptions } from "./category-options";
import { MerchantAvatar } from "./merchant-avatar";
import type {
  AccountDTO,
  CategoryDTO,
  RawNotificationDTO,
  TransactionDTO,
} from "./types";

function ReviewItemCard({
  item,
  categories,
  accounts,
  onResolved,
}: {
  item: RawNotificationDTO;
  categories: CategoryDTO[];
  accounts: AccountDTO[];
  onResolved: () => void;
}) {
  const [amountInput, setAmountInput] = useState(
    item.parsedPayload?.suggestedAmountCents
      ? (item.parsedPayload.suggestedAmountCents / 100)
          .toFixed(2)
          .replace(".", ",")
      : ""
  );
  const [currency, setCurrency] = useState(
    item.parsedPayload?.suggestedCurrency ?? "EUR"
  );
  const [type, setType] = useState<TransactionType>("expense");
  const [merchant, setMerchant] = useState(
    item.parsedPayload?.suggestedMerchant ?? item.title ?? ""
  );
  const [categoryId, setCategoryId] = useState("cat_sonstiges");
  const [accountId, setAccountId] = useState(
    item.parsedPayload?.accountId ?? "acc_other"
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resolveCreate() {
    setError(null);
    const amountCents = parseUserAmountToCents(amountInput);
    if (!amountCents || amountCents <= 0) {
      setError("Bitte gültigen Betrag eingeben.");
      return;
    }
    if (!merchant.trim()) {
      setError("Bitte Händler/Beschreibung angeben.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/review/${item.id}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_transaction",
          amountCents,
          currency,
          type,
          merchant: merchant.trim(),
          categoryId: type === "transfer" ? "cat_transfer" : categoryId,
          accountId,
        }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setError(d.error || "Fehler beim Übernehmen.");
        return;
      }
      onResolved();
    } finally {
      setBusy(false);
    }
  }

  async function resolveIgnore() {
    setBusy(true);
    try {
      await fetch(`/api/review/${item.id}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ignore" }),
      });
      onResolved();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="font-medium text-amber-600 dark:text-amber-400">
              {item.sourceApp || "Unbekannte App"}
            </span>
            <span>·</span>
            <span className="tabular-nums">
              {formatBerlinDateTime(item.receivedAt)}
            </span>
          </div>
          <p className="text-xs font-mono break-all rounded-lg bg-[var(--surface-muted)] px-2.5 py-2 text-[var(--text)]">
            {item.rawText}
          </p>
          {item.parserReason && (
            <p className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {item.parserReason}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <input
          type="text"
          placeholder="Betrag (z. B. 12,50)"
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
          className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs tabular-nums"
        />
        <select
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
        >
          <option value="EUR">EUR</option>
          <option value="USD">USD</option>
          <option value="GBP">GBP</option>
          <option value="CHF">CHF</option>
        </select>
        <select
          value={type}
          onChange={(e) => {
            const next = e.target.value as TransactionType;
            setType(next);
            const defCat = defaultCategoryIdForType(next);
            if (defCat) setCategoryId(defCat);
          }}
          className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
        >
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
        <input
          type="text"
          placeholder="Händler"
          value={merchant}
          onChange={(e) => setMerchant(e.target.value)}
          className="col-span-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
        >
          <CategorySelectOptions categories={categories} />
        </select>
        <select
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={resolveIgnore}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Ignorieren
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={resolveCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 text-white px-3 py-1.5 text-xs font-medium hover:bg-teal-700 disabled:opacity-50"
        >
          <Check className="h-3.5 w-3.5" />
          Übernehmen
        </button>
      </div>
    </div>
  );
}

export function ReviewPanel({
  rawNotifications,
  pendingTransactions,
  categories,
  accounts,
  onChanged,
}: {
  rawNotifications: RawNotificationDTO[];
  pendingTransactions: TransactionDTO[];
  categories: CategoryDTO[];
  accounts: AccountDTO[];
  onChanged: () => void;
}) {
  async function confirmPendingTx(txId: string) {
    await fetch(`/api/transactions/${txId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "confirmed" }),
    });
    onChanged();
  }

  async function ignorePendingTx(txId: string) {
    await fetch(`/api/transactions/${txId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "ignored" }),
    });
    onChanged();
  }

  const totalOpen = rawNotifications.length + pendingTransactions.length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Prüfliste</h2>
        <p className="text-sm text-[var(--text-muted)]">
          Unklare Mitteilungen und vorgemerkte Kartenreservierungen werden hier
          gesammelt, ohne Summen zu verfälschen.
        </p>
      </div>

      {totalOpen === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
          <p className="text-sm font-medium">Alles geprüft</p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Aktuell gibt es keine offenen Prüffälle oder unklaren Meldungen.
          </p>
        </div>
      ) : (
        <>
          {rawNotifications.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Unklare Rohmeldungen ({rawNotifications.length})
              </h3>
              {rawNotifications.map((item) => (
                <ReviewItemCard
                  key={item.id}
                  item={item}
                  categories={categories}
                  accounts={accounts}
                  onResolved={onChanged}
                />
              ))}
            </section>
          )}

          {pendingTransactions.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Kartenreservierungen & offene Buchungen (
                {pendingTransactions.length})
              </h3>
              {pendingTransactions.map((tx) => {
                const cat = categories.find((c) => c.id === tx.categoryId);
                return (
                <div
                  key={tx.id}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <MerchantAvatar
                      merchant={tx.merchant}
                      type={tx.type}
                      categoryId={tx.categoryId}
                      accountId={tx.accountId}
                      categoryColor={cat?.color}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{tx.merchant}</p>
                      <p className="text-xs text-[var(--text-muted)] tabular-nums">
                        {formatBerlinDateTime(tx.occurredAt)} ·{" "}
                        {tx.status === "pending_card"
                          ? "Kartenreservierung (noch nicht in Summe)"
                          : "Prüfung offen"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-semibold tabular-nums mr-2">
                      {formatCents(tx.amountCents, tx.currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => ignorePendingTx(tx.id)}
                      className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs hover:bg-[var(--surface-muted)]"
                    >
                      Ignorieren
                    </button>
                    <button
                      type="button"
                      onClick={() => confirmPendingTx(tx.id)}
                      className="rounded-xl bg-teal-600 text-white px-3 py-1.5 text-xs font-medium hover:bg-teal-700"
                    >
                      Bestätigen
                    </button>
                  </div>
                </div>
                );
              })}
            </section>
          )}
        </>
      )}
    </div>
  );
}
