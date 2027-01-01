"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Pencil,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { formatCents, parseUserAmountToCents } from "@/lib/finance/money";
import {
  buildNetWorthReminderIcs,
  getMonthEndDateString,
} from "@/lib/finance/net-worth";
import {
  formatBerlinMonthLabel,
  getCurrentBerlinMonthKey,
} from "@/lib/finance/timezone";
import type { NetWorthPayload, NetWorthSnapshotDTO } from "./types";

function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function parseOptionalEuroToCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const parsed = parseUserAmountToCents(trimmed);
  if (parsed === null || parsed < 0) return null;
  return parsed;
}

function formatShortMonth(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  const labels = [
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
  const idx = Number.parseInt(m ?? "1", 10) - 1;
  return `${labels[idx] ?? m} ${y?.slice(2) ?? ""}`;
}

function formatDateDe(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  if (!y || !m || !d) return isoDate;
  return `${d}.${m}.${y}`;
}

function NetWorthTrendChart({ rows }: { rows: NetWorthSnapshotDTO[] }) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-[var(--text-muted)] py-8 text-center">
        Noch keine Stände erfasst.
      </p>
    );
  }

  const allValues = rows.flatMap((r) => [
    r.totalAssetsCents,
    r.totalDebtCents,
    r.netWorthCents,
  ]);
  const rawMax = Math.max(1_000_000, ...allValues);
  const rawMin = Math.min(0, ...allValues);
  const stepEur = 20_000;
  const maxCents = Math.ceil(rawMax / 100 / stepEur) * stepEur * 100;
  const minCents = Math.floor(rawMin / 100 / stepEur) * stepEur * 100;
  const rangeCents = Math.max(100, maxCents - minCents);

  const ticks: number[] = [];
  for (let v = minCents; v <= maxCents; v += stepEur * 100) {
    ticks.push(v);
  }

  const width = 760;
  const height = 240;
  const padLeft = 68;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const toX = (idx: number) =>
    padLeft + (rows.length > 1 ? (idx / (rows.length - 1)) * plotW : plotW / 2);
  const toY = (cents: number) =>
    padTop + plotH - ((cents - minCents) / rangeCents) * plotH;

  const buildPath = (getter: (r: NetWorthSnapshotDTO) => number) =>
    rows
      .map(
        (r, i) =>
          `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(getter(r)).toFixed(1)}`
      )
      .join(" ");

  const netWorthPath = buildPath((r) => r.netWorthCents);
  const assetsPath = buildPath((r) => r.totalAssetsCents);
  const debtPath = buildPath((r) => r.totalDebtCents);

  const baseY = toY(Math.max(0, minCents));
  const areaPath = `${netWorthPath} L ${toX(rows.length - 1).toFixed(1)} ${baseY.toFixed(1)} L ${toX(0).toFixed(1)} ${baseY.toFixed(1)} Z`;

  const xLabelStep = Math.max(1, Math.ceil(rows.length / 7));

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)] mb-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-teal-600 dark:bg-teal-400" />
          Nettovermögen
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/70" />
          Vermögen gesamt
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500/80" />
          Schulden gesamt
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-60 overflow-visible"
        role="img"
        aria-label="Entwicklung von Vermögen, Schulden und Nettovermögen"
      >
        {ticks.map((tick) => {
          const y = toY(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="currentColor"
                className={
                  tick === 0
                    ? "text-slate-300 dark:text-zinc-700"
                    : "text-slate-200 dark:text-zinc-800"
                }
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-slate-500 dark:fill-zinc-400 text-[10px] tabular-nums"
              >
                {`${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 }).format(Math.round(tick / 100))} €`}
              </text>
            </g>
          );
        })}

        <path d={areaPath} className="fill-teal-500/10 dark:fill-teal-400/10" />

        <path
          d={assetsPath}
          fill="none"
          stroke="currentColor"
          className="text-emerald-500/70 dark:text-emerald-400/60"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          d={debtPath}
          fill="none"
          stroke="currentColor"
          className="text-amber-500/80 dark:text-amber-400/70"
          strokeWidth="1.6"
          strokeDasharray="4 4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          d={netWorthPath}
          fill="none"
          stroke="currentColor"
          className="text-teal-600 dark:text-teal-400"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {rows.map((r, i) => {
          const cx = toX(i);
          const cy = toY(r.netWorthCents);
          const showLabel =
            i === 0 || i === rows.length - 1 || i % xLabelStep === 0;
          return (
            <g key={r.month}>
              <circle
                cx={cx}
                cy={cy}
                r="3.2"
                className="fill-teal-600 dark:fill-teal-400"
              >
                <title>
                  {`${formatBerlinMonthLabel(r.month)} (${formatDateDe(r.recordedAt)})\nNettovermögen: ${formatCents(r.netWorthCents)}\nVermögen: ${formatCents(r.totalAssetsCents)} (Depot ${formatCents(r.depotCents)}, Immobiliensparkonto ${formatCents(r.realEstateSavingsCents)})\nSchulden: ${formatCents(r.totalDebtCents)} (KfW ${formatCents(r.debtKfwCents)}, Studierendenwerk ${formatCents(r.debtStudierendenwerkCents)})`}
                </title>
              </circle>
              {showLabel && (
                <text
                  x={cx}
                  y={height - 6}
                  textAnchor={
                    i === 0 ? "start" : i === rows.length - 1 ? "end" : "middle"
                  }
                  className="fill-slate-500 dark:fill-zinc-400 text-[10px] tabular-nums"
                >
                  {formatShortMonth(r.month)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function NetWorthPanel({
  refreshTick,
  onChanged,
}: {
  refreshTick: number;
  onChanged: () => void;
}) {
  const [data, setData] = useState<NetWorthPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const formRef = useRef<HTMLFormElement | null>(null);
  const [formMonth, setFormMonth] = useState<string>(() =>
    getCurrentBerlinMonthKey()
  );
  const [depotInput, setDepotInput] = useState("");
  const [realEstateInput, setRealEstateInput] = useState("");
  const [cashOtherInput, setCashOtherInput] = useState("");
  const [kfwInput, setKfwInput] = useState("");
  const [studierendenwerkInput, setStudierendenwerkInput] = useState("");
  const [bafoegInput, setBafoegInput] = useState("");
  const [debtOtherInput, setDebtOtherInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [showOptionalFields, setShowOptionalFields] = useState(false);

  const [saving, setSaving] = useState(false);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [confirmDeleteMonth, setConfirmDeleteMonth] = useState<string | null>(
    null
  );
  const [initializedMonth, setInitializedMonth] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/net-worth", { cache: "no-store" });
      if (!res.ok) {
        setError(`Vermögensbilanz konnte nicht geladen werden (${res.status}).`);
        return;
      }
      const payload = (await res.json()) as NetWorthPayload;
      setData(payload);

      if (!initializedMonth) {
        const target = payload.reminder.isDue
          ? payload.reminder.targetMonth
          : getCurrentBerlinMonthKey();
        setFormMonth(target);
        const existing = payload.snapshots.find((s) => s.month === target);
        if (existing) {
          setDepotInput(centsToInput(existing.depotCents));
          setRealEstateInput(centsToInput(existing.realEstateSavingsCents));
          setCashOtherInput(
            existing.cashOtherCents > 0
              ? centsToInput(existing.cashOtherCents)
              : ""
          );
          setKfwInput(centsToInput(existing.debtKfwCents));
          setStudierendenwerkInput(
            centsToInput(existing.debtStudierendenwerkCents)
          );
          setBafoegInput(
            existing.debtBafoegCents > 0
              ? centsToInput(existing.debtBafoegCents)
              : ""
          );
          setDebtOtherInput(
            existing.debtOtherCents > 0
              ? centsToInput(existing.debtOtherCents)
              : ""
          );
          setNoteInput(existing.note);
        }
        setInitializedMonth(true);
      }
    } catch {
      setError("Offline oder Server nicht erreichbar.");
    } finally {
      setLoading(false);
    }
  }, [initializedMonth]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  const snapshots = data?.snapshots ?? [];
  const latest = snapshots.length > 0 ? snapshots[snapshots.length - 1] : null;
  const reverseSnapshots = useMemo(
    () => [...snapshots].reverse(),
    [snapshots]
  );

  function loadSnapshotIntoForm(targetMonth: string) {
    setFormMonth(targetMonth);
    setFormMsg(null);
    setFormErr(null);
    const existing = snapshots.find((s) => s.month === targetMonth);
    if (existing) {
      setDepotInput(centsToInput(existing.depotCents));
      setRealEstateInput(centsToInput(existing.realEstateSavingsCents));
      setCashOtherInput(
        existing.cashOtherCents > 0 ? centsToInput(existing.cashOtherCents) : ""
      );
      setKfwInput(centsToInput(existing.debtKfwCents));
      setStudierendenwerkInput(centsToInput(existing.debtStudierendenwerkCents));
      setBafoegInput(
        existing.debtBafoegCents > 0
          ? centsToInput(existing.debtBafoegCents)
          : ""
      );
      setDebtOtherInput(
        existing.debtOtherCents > 0 ? centsToInput(existing.debtOtherCents) : ""
      );
      setNoteInput(existing.note);
      if (
        existing.cashOtherCents > 0 ||
        existing.debtBafoegCents > 0 ||
        existing.debtOtherCents > 0
      ) {
        setShowOptionalFields(true);
      }
    } else {
      setDepotInput("");
      setRealEstateInput("");
      setCashOtherInput("");
      setKfwInput("");
      setStudierendenwerkInput("");
      setBafoegInput("");
      setDebtOtherInput("");
      setNoteInput("");
    }
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function handleMonthChange(nextMonth: string) {
    if (!/^\d{4}-\d{2}$/.test(nextMonth)) {
      setFormMonth(nextMonth);
      return;
    }
    loadSnapshotIntoForm(nextMonth);
  }

  const livePreview = useMemo(() => {
    const depot = parseOptionalEuroToCents(depotInput) ?? 0;
    const realEstate = parseOptionalEuroToCents(realEstateInput) ?? 0;
    const cashOther = parseOptionalEuroToCents(cashOtherInput) ?? 0;
    const kfw = parseOptionalEuroToCents(kfwInput) ?? 0;
    const stud = parseOptionalEuroToCents(studierendenwerkInput) ?? 0;
    const bafoeg = parseOptionalEuroToCents(bafoegInput) ?? 0;
    const otherDebt = parseOptionalEuroToCents(debtOtherInput) ?? 0;
    const assets = depot + realEstate + cashOther;
    const debt = kfw + stud + bafoeg + otherDebt;
    return { assets, debt, netWorth: assets - debt };
  }, [
    depotInput,
    realEstateInput,
    cashOtherInput,
    kfwInput,
    studierendenwerkInput,
    bafoegInput,
    debtOtherInput,
  ]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormErr(null);
    setFormMsg(null);

    if (!/^\d{4}-\d{2}$/.test(formMonth)) {
      setFormErr("Bitte gültigen Monat auswählen.");
      return;
    }

    const depotCents = parseOptionalEuroToCents(depotInput);
    const realEstateSavingsCents = parseOptionalEuroToCents(realEstateInput);
    const cashOtherCents = parseOptionalEuroToCents(cashOtherInput);
    const debtKfwCents = parseOptionalEuroToCents(kfwInput);
    const debtStudierendenwerkCents = parseOptionalEuroToCents(
      studierendenwerkInput
    );
    const debtBafoegCents = parseOptionalEuroToCents(bafoegInput);
    const debtOtherCents = parseOptionalEuroToCents(debtOtherInput);

    if (
      depotCents === null ||
      realEstateSavingsCents === null ||
      cashOtherCents === null ||
      debtKfwCents === null ||
      debtStudierendenwerkCents === null ||
      debtBafoegCents === null ||
      debtOtherCents === null
    ) {
      setFormErr("Bitte gültige Euro-Beträge eingeben (z. B. 96.290,00).");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/net-worth", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month: formMonth,
          recordedAt: getMonthEndDateString(formMonth),
          depotCents,
          realEstateSavingsCents,
          cashOtherCents,
          debtKfwCents,
          debtStudierendenwerkCents,
          debtBafoegCents,
          debtOtherCents,
          note: noteInput.trim(),
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setFormErr(errData.error || "Speichern fehlgeschlagen.");
        return;
      }
      setFormMsg(
        `Stand für ${formatBerlinMonthLabel(formMonth)} gespeichert.`
      );
      await load();
      onChanged();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(targetMonth: string) {
    const res = await fetch(
      `/api/net-worth?month=${encodeURIComponent(targetMonth)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setConfirmDeleteMonth(null);
      await load();
      onChanged();
    }
  }

  function handleDownloadReminderIcs() {
    const ics = buildNetWorthReminderIcs(getCurrentBerlinMonthKey());
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "haushaltsbuch-vermoegensbilanz-erinnerung.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const reminder = data?.reminder;
  const editingExisting = snapshots.some((s) => s.month === formMonth);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Vermögensbilanz</h2>
          <p className="text-sm text-[var(--text-muted)]">
            Monatsendstände für Depot, Immobiliensparkonto und Schulden (KfW
            Bank & Studierendenwerk).
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadReminderIcs}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium hover:bg-[var(--surface-muted)]"
          title="Wiederkehrende Monatsende-Erinnerung für Apple Kalender / iPhone herunterladen"
        >
          <CalendarPlus className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
          Kalender-Erinnerung (.ics)
        </button>
      </div>

      {/* Month-end Reminder Banner */}
      {reminder?.isDue && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
            <Bell className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-semibold">
                Erinnerung zum Monatsende:{" "}
                <span className="capitalize">
                  {formatBerlinMonthLabel(reminder.targetMonth)}
                </span>{" "}
                noch nicht eingetragen
              </p>
              <p className="text-xs opacity-85 mt-0.5">
                Bitte aktuelle Stände für Depot, Immobiliensparkonto, KfW Bank
                und Studierendenwerk eintragen.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => loadSnapshotIntoForm(reminder.targetMonth)}
            className="rounded-xl bg-amber-600 text-white px-3.5 py-2 text-xs font-medium hover:bg-amber-700 shrink-0"
          >
            Jetzt für {formatShortMonth(reminder.targetMonth)} eintragen
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      {latest && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Nettovermögen ({formatShortMonth(latest.month)})
            </p>
            <p
              className={`text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums mt-2 ${
                latest.netWorthCents >= 0
                  ? "text-teal-700 dark:text-teal-300"
                  : "text-red-600 dark:text-red-400"
              }`}
            >
              {formatCents(latest.netWorthCents)}
            </p>
            {latest.deltaNetWorthCents !== null && (
              <p
                className={`text-xs mt-1 tabular-nums ${
                  latest.deltaNetWorthCents >= 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-red-600 dark:text-red-400"
                }`}
              >
                {formatCents(latest.deltaNetWorthCents, "EUR", {
                  showSign: true,
                })}
                {latest.deltaNetWorthPct !== null
                  ? ` (${latest.deltaNetWorthPct >= 0 ? "+" : ""}${latest.deltaNetWorthPct.toFixed(1).replace(".", ",")} %) zum Vormonat`
                  : " zum Vormonat"}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Depot
            </p>
            <p className="text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums mt-2">
              {formatCents(latest.depotCents)}
            </p>
            {latest.deltaDepotCents !== null && (
              <p
                className={`text-xs mt-1 tabular-nums ${
                  latest.deltaDepotCents >= 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-red-600 dark:text-red-400"
                }`}
              >
                {formatCents(latest.deltaDepotCents, "EUR", { showSign: true })}{" "}
                zum Vormonat
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Immobiliensparkonto
            </p>
            <p className="text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums mt-2">
              {formatCents(latest.realEstateSavingsCents)}
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
              {latest.cashOtherCents > 0
                ? `+ Giro & Tagesgeld: ${formatCents(latest.cashOtherCents)}`
                : `Vermögen gesamt: ${formatCents(latest.totalAssetsCents)}`}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Schulden gesamt
            </p>
            <p className="text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums mt-2 text-amber-700 dark:text-amber-300">
              {formatCents(latest.totalDebtCents)}
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
              KfW: {formatCents(latest.debtKfwCents)} · Stud.-Werk:{" "}
              {formatCents(latest.debtStudierendenwerkCents)}
            </p>
          </div>
        </div>
      )}

      {/* Trend Chart */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold">Vermögensentwicklung</h3>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            {snapshots.length} Monate
          </span>
        </div>
        {loading && snapshots.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)] py-8 text-center">
            Lade Vermögensbilanz…
          </p>
        ) : (
          <NetWorthTrendChart rows={snapshots} />
        )}
      </section>

      {/* Month-end Manual Entry Form */}
      <form
        ref={formRef}
        onSubmit={handleSave}
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">
              {editingExisting
                ? `Monatsstand bearbeiten (${formatBerlinMonthLabel(formMonth)})`
                : `Monatsendstand eintragen`}
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Stichtag: {formatDateDe(getMonthEndDateString(formMonth))} ·
              Manuelle Erfassung zum Monatsende.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs text-[var(--text-muted)]">Monat</label>
            <input
              type="month"
              value={formMonth}
              onChange={(e) => handleMonthChange(e.target.value)}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs tabular-nums"
            />
          </div>
        </div>

        {/* Core 4 Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
              Depot (€)
            </label>
            <input
              type="text"
              inputMode="decimal"
              placeholder={
                latest ? centsToInput(latest.depotCents) : "z. B. 96.290,00"
              }
              value={depotInput}
              onChange={(e) => setDepotInput(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
              Immobiliensparkonto (€)
            </label>
            <input
              type="text"
              inputMode="decimal"
              placeholder={
                latest
                  ? centsToInput(latest.realEstateSavingsCents)
                  : "z. B. 5.000,00"
              }
              value={realEstateInput}
              onChange={(e) => setRealEstateInput(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
              KfW Bank Schulden (€)
            </label>
            <input
              type="text"
              inputMode="decimal"
              placeholder={
                latest ? centsToInput(latest.debtKfwCents) : "z. B. 44.245,55"
              }
              value={kfwInput}
              onChange={(e) => setKfwInput(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
              Studierendenwerk Schulden (€)
            </label>
            <input
              type="text"
              inputMode="decimal"
              placeholder={
                latest
                  ? centsToInput(latest.debtStudierendenwerkCents)
                  : "z. B. 2.340,00"
              }
              value={studierendenwerkInput}
              onChange={(e) => setStudierendenwerkInput(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
            />
          </div>
        </div>

        {/* Optional Additional Accounts / Legacy Debts */}
        <div>
          <button
            type="button"
            onClick={() => setShowOptionalFields((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            {showOptionalFields ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            Weitere Konten, Altschulden & Notiz (optional)
          </button>

          {showOptionalFields && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Girokonto & Tagesgeld (€)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={cashOtherInput}
                  onChange={(e) => setCashOtherInput(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  BAföG-Schulden (€)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={bafoegInput}
                  onChange={(e) => setBafoegInput(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Sonstige Schulden (€)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={debtOtherInput}
                  onChange={(e) => setDebtOtherInput(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Notiz
                </label>
                <input
                  type="text"
                  placeholder="Optionaler Hinweis"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none"
                />
              </div>
            </div>
          )}
        </div>

        {/* Live Calculation Bar + Submit */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)]">
          <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
            <span>
              <span className="text-[var(--text-muted)]">Vermögen: </span>
              <span className="font-semibold">
                {formatCents(livePreview.assets)}
              </span>
            </span>
            <span>
              <span className="text-[var(--text-muted)]">Schulden: </span>
              <span className="font-semibold text-amber-700 dark:text-amber-300">
                {formatCents(livePreview.debt)}
              </span>
            </span>
            <span>
              <span className="text-[var(--text-muted)]">Nettovermögen: </span>
              <span
                className={`font-semibold ${
                  livePreview.netWorth >= 0
                    ? "text-teal-700 dark:text-teal-300"
                    : "text-red-600 dark:text-red-400"
                }`}
              >
                {formatCents(livePreview.netWorth)}
              </span>
            </span>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 text-white px-4 py-2 text-xs font-medium hover:bg-teal-700 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Speichert…" : "Monatsstand speichern"}
          </button>
        </div>

        {formErr && (
          <p className="text-xs text-red-600 dark:text-red-400">{formErr}</p>
        )}
        {formMsg && (
          <p className="text-xs text-teal-600 dark:text-teal-400">{formMsg}</p>
        )}
      </form>

      {/* Historical Table */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <h3 className="text-sm font-semibold">Monatsverlauf</h3>
          <span className="text-xs text-[var(--text-muted)]">
            Neuester Stand zuerst
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)]/60 text-[var(--text-muted)]">
                <th className="py-2.5 px-4 text-left font-medium">Monat</th>
                <th className="py-2.5 px-3 text-right font-medium">Depot</th>
                <th className="py-2.5 px-3 text-right font-medium">
                  Immo-Spar
                </th>
                <th className="py-2.5 px-3 text-right font-medium">
                  Giro/Tagesg.
                </th>
                <th className="py-2.5 px-3 text-right font-medium">KfW</th>
                <th className="py-2.5 px-3 text-right font-medium">
                  Stud.-Werk
                </th>
                <th className="py-2.5 px-3 text-right font-medium">
                  Schulden ges.
                </th>
                <th className="py-2.5 px-3 text-right font-medium">
                  Nettovermögen
                </th>
                <th className="py-2.5 px-3 text-right font-medium">Δ Vorm.</th>
                <th className="py-2.5 px-3 text-right font-medium">Aktion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {reverseSnapshots.map((row) => (
                <tr
                  key={row.month}
                  className="hover:bg-[var(--surface-muted)]/40 transition-colors"
                >
                  <td className="py-2.5 px-4 font-medium whitespace-nowrap">
                    <div>{formatShortMonth(row.month)}</div>
                    <div className="text-[10px] text-[var(--text-muted)] font-normal">
                      {formatDateDe(row.recordedAt)}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    {formatCents(row.depotCents)}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    {formatCents(row.realEstateSavingsCents)}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap text-[var(--text-muted)]">
                    {formatCents(row.cashOtherCents)}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    {formatCents(row.debtKfwCents)}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    {formatCents(row.debtStudierendenwerkCents)}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap text-amber-700 dark:text-amber-300 font-medium">
                    {formatCents(row.totalDebtCents)}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap font-semibold text-teal-700 dark:text-teal-300">
                    {formatCents(row.netWorthCents)}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right whitespace-nowrap ${
                      row.deltaNetWorthCents === null
                        ? "text-[var(--text-muted)]"
                        : row.deltaNetWorthCents >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {row.deltaNetWorthCents === null
                      ? "–"
                      : formatCents(row.deltaNetWorthCents, "EUR", {
                          showSign: true,
                        })}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => loadSnapshotIntoForm(row.month)}
                        className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                        aria-label={`${row.month} bearbeiten`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {confirmDeleteMonth === row.month ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDelete(row.month)}
                            className="rounded-lg bg-red-600 text-white px-2 py-0.5 text-[10px] font-medium hover:bg-red-700"
                          >
                            Löschen
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMonth(null)}
                            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                            aria-label="Abbrechen"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteMonth(row.month)}
                          className="rounded-lg p-1 text-[var(--text-muted)] hover:text-red-600 hover:bg-[var(--surface-muted)]"
                          aria-label={`${row.month} löschen`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
