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
  FI_TARGET_FACTOR,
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

function parseOptionalEuroToCents(
  raw: string,
  emptyFallbackCents = 0
): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return emptyFallbackCents;
  const parsed = parseUserAmountToCents(trimmed);
  if (parsed === null || parsed < 0) return null;
  return parsed;
}

/** Leeres Feld behält den vorhandenen Wert (null = nicht erfasst), undefined = ungültig. */
function parseMetricInput(
  raw: string,
  existing: number | null,
  allowNegative = false
): number | null | undefined {
  const trimmed = raw.trim().replace(/^[−–]/, "-").replace(/%$/, "");
  if (!trimmed) return existing;
  const parsed = parseUserAmountToCents(trimmed);
  if (parsed === null) return undefined;
  if (!trimmed.startsWith("-")) return parsed;
  return allowNegative ? -parsed : undefined;
}

function metricToInput(value: number | null): string {
  return value === null ? "" : centsToInput(value);
}

function formatNumberDe(value: number, digits: number): string {
  return Math.abs(value).toLocaleString("de-DE", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatSignedPct(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${formatNumberDe(value, 1)} %`;
}

function signedTone(value: number, positiveIsGood = true): string {
  if (value === 0) return "text-[var(--text-muted)]";
  return value > 0 === positiveIsGood
    ? "text-emerald-700 dark:text-emerald-400"
    : "text-red-600 dark:text-red-400";
}

function StatCard({
  label,
  value,
  valueClassName = "",
  children,
}: {
  label: string;
  value: string;
  valueClassName?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <p className="text-xs font-medium text-[var(--text-muted)]">{label}</p>
      <p
        className={`text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums mt-2 ${valueClassName}`}
      >
        {value}
      </p>
      <div className="text-xs text-[var(--text-muted)] mt-1 space-y-0.5 tabular-nums">
        {children}
      </div>
    </div>
  );
}

function DeltaLine({
  cents,
  pct = null,
  suffix,
  positiveIsGood = true,
}: {
  cents: number | null;
  pct?: number | null;
  suffix: string;
  positiveIsGood?: boolean;
}) {
  if (cents === null) return null;
  return (
    <p className={signedTone(cents, positiveIsGood)}>
      {formatCents(cents, "EUR", { showSign: true })}
      {pct !== null ? ` (${formatSignedPct(pct)})` : ""} {suffix}
    </p>
  );
}

function MonthStats({ row }: { row: NetWorthSnapshotDTO }) {
  const debtParts = [
    ["KfW", row.debtKfwCents],
    ["Stud.-Werk", row.debtStudierendenwerkCents],
    ["BAföG", row.debtBafoegCents],
    ["Sonstige", row.debtOtherCents],
  ] as const;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <StatCard
        label="Nettovermögen"
        value={formatCents(row.netWorthCents)}
        valueClassName={
          row.netWorthCents >= 0
            ? "text-teal-700 dark:text-teal-300"
            : "text-red-600 dark:text-red-400"
        }
      >
        <DeltaLine
          cents={row.deltaNetWorthCents}
          pct={row.deltaNetWorthPct}
          suffix="zum Vormonat"
        />
        <p>Vermögen gesamt: {formatCents(row.totalAssetsCents)}</p>
      </StatCard>

      <StatCard
        label="Depot (Trade Republic)"
        value={formatCents(row.depotCents)}
      >
        <DeltaLine cents={row.deltaDepotCents} suffix="zum Vormonat" />
        {row.depositsCents !== null && (
          <p>
            {row.depositsCents < 0 ? "Entnahmen" : "Einzahlungen"}:{" "}
            {formatCents(Math.abs(row.depositsCents))}
          </p>
        )}
      </StatCard>

      <StatCard
        label="Immo-Spar, Konten & Bargeld"
        value={formatCents(row.realEstateSavingsCents + row.liquidCashCents)}
      >
        <DeltaLine cents={row.deltaCashAndSavingsCents} suffix="zum Vormonat" />
        <p>
          Immo-Spar: {formatCents(row.realEstateSavingsCents)} · Konten & Bar:{" "}
          {formatCents(row.liquidCashCents)}
        </p>
      </StatCard>

      <StatCard
        label="Schulden gesamt"
        value={formatCents(row.totalDebtCents)}
        valueClassName="text-amber-700 dark:text-amber-300"
      >
        <DeltaLine
          cents={row.deltaDebtCents}
          suffix="zum Vormonat"
          positiveIsGood={false}
        />
        {row.debtRepaymentCents !== null && (
          <p>
            Tilgung: {formatCents(row.debtRepaymentCents)}
            {row.deltaDebtExclRepaymentCents !== null &&
              ` · ohne Tilgung: ${formatCents(row.deltaDebtExclRepaymentCents, "EUR", { showSign: true })}`}
          </p>
        )}
        <p>
          {debtParts
            .filter(([, cents]) => cents > 0)
            .map(([label, cents]) => `${label}: ${formatCents(cents)}`)
            .join(" · ")}
        </p>
      </StatCard>

      <StatCard
        label="Depotentwicklung ohne Einzahlungen"
        value={
          row.depotReturnCents !== null
            ? formatCents(row.depotReturnCents, "EUR", { showSign: true })
            : "–"
        }
        valueClassName={
          row.depotReturnCents !== null ? signedTone(row.depotReturnCents) : ""
        }
      >
        <p>
          {row.depotReturnPct !== null
            ? `${formatSignedPct(row.depotReturnPct)} zum Vormonat`
            : "Einzahlungen nicht erfasst"}
        </p>
      </StatCard>

      <StatCard
        label="Netto ohne Einzahlungen & Tilgung"
        value={
          row.organicChangeCents !== null
            ? formatCents(row.organicChangeCents, "EUR", { showSign: true })
            : "–"
        }
        valueClassName={
          row.organicChangeCents !== null
            ? signedTone(row.organicChangeCents)
            : ""
        }
      >
        <p>
          {row.organicChangePct !== null
            ? `${formatSignedPct(row.organicChangePct)} zum Vormonat`
            : "Einzahlungen oder Tilgung nicht erfasst"}
        </p>
        {row.inflationRateBp !== null && (
          <p>
            {row.organicChangeRealPct !== null &&
              `Inflationsbereinigt: ${formatSignedPct(row.organicChangeRealPct)} · `}
            Inflation: {row.inflationRateBp < 0 ? "−" : ""}
            {formatNumberDe(row.inflationRateBp / 100, 1)} %
          </p>
        )}
      </StatCard>

      <StatCard
        label="Ø Monatsausgaben"
        value={
          row.avgMonthlyExpensesCents !== null
            ? formatCents(row.avgMonthlyExpensesCents)
            : "–"
        }
      >
        <p>
          {row.avgMonthlyExpensesCents !== null
            ? "Schnitt seit Jahresbeginn"
            : "Nicht erfasst"}
        </p>
      </StatCard>

      <StatCard
        label="FI-Faktor"
        value={
          row.fiFactor !== null
            ? `${row.fiFactor < 0 ? "−" : ""}${formatNumberDe(row.fiFactor, 2)}`
            : "–"
        }
      >
        <p>
          {row.fiProgressPct !== null
            ? `${row.fiProgressPct < 0 ? "−" : ""}${formatNumberDe(row.fiProgressPct, 2)} % vom Ziel ${FI_TARGET_FACTOR}`
            : "Ø Monatsausgaben nicht erfasst"}
        </p>
        <p>Nettovermögen ÷ Jahresausgaben</p>
      </StatCard>
    </div>
  );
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

function NetWorthTrendChart({
  rows,
  selectedMonth,
  onSelectMonth,
}: {
  rows: NetWorthSnapshotDTO[];
  selectedMonth: string | null;
  onSelectMonth?: (month: string) => void;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [pinnedMonth, setPinnedMonth] = useState<string | null>(null);

  if (rows.length === 0) {
    return (
      <p className="text-sm text-[var(--text-muted)] py-8 text-center">
        Noch keine Stände erfasst.
      </p>
    );
  }

  // Hover hat Vorrang, sonst ist der oben gewählte Monat markiert.
  const selectedIdx = rows.findIndex((r) => r.month === selectedMonth);
  const activeIdx =
    hoveredIdx !== null
      ? Math.min(hoveredIdx, rows.length - 1)
      : selectedIdx >= 0
        ? selectedIdx
        : null;
  const activeRow = activeIdx !== null ? rows[activeIdx] : null;
  const showTooltip =
    hoveredIdx !== null ||
    (pinnedMonth !== null && pinnedMonth === selectedMonth);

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

  const width = 1040;
  const height = 250;
  const padLeft = 72;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 30;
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

  const xLabelStep = Math.max(1, Math.ceil(rows.length / 8));
  const stepX = rows.length > 1 ? plotW / (rows.length - 1) : plotW;
  const tooltipLeftPct =
    activeIdx !== null ? (toX(activeIdx) / width) * 100 : 50;
  const placeLeftOfPoint = tooltipLeftPct >= 50;

  return (
    <div className="w-full space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
        <div className="flex flex-wrap items-center gap-4">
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
        <span className="text-[11px]">
          Punkt mit Maus anfahren oder anklicken
        </span>
      </div>

      <div
        className="relative w-full max-w-[1040px] mx-auto"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {activeRow && showTooltip && (
          <div
            className="pointer-events-none absolute top-2 z-20 w-56 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-sm p-3 shadow-lg text-xs tabular-nums transition-all duration-75"
            style={{
              left: `${tooltipLeftPct}%`,
              transform: placeLeftOfPoint
                ? "translateX(calc(-100% - 14px))"
                : "translateX(14px)",
            }}
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-[var(--border)]">
              <span className="font-semibold capitalize">
                {formatBerlinMonthLabel(activeRow.month)}
              </span>
              <span className="text-[10px] text-[var(--text-muted)]">
                {formatDateDe(activeRow.recordedAt)}
              </span>
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-muted)]">Nettovermögen</span>
                <span className="font-semibold text-teal-700 dark:text-teal-300">
                  {formatCents(activeRow.netWorthCents)}
                </span>
              </div>
              {activeRow.deltaNetWorthCents !== null && (
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-muted)]">Δ Vormonat</span>
                  <span
                    className={
                      activeRow.deltaNetWorthCents >= 0
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                    }
                  >
                    {formatCents(activeRow.deltaNetWorthCents, "EUR", {
                      showSign: true,
                    })}
                    {activeRow.deltaNetWorthPct !== null
                      ? ` (${activeRow.deltaNetWorthPct >= 0 ? "+" : ""}${activeRow.deltaNetWorthPct.toFixed(1).replace(".", ",")} %)`
                      : ""}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[var(--border)]">
                <span className="text-[var(--text-muted)]">Vermögen</span>
                <span>{formatCents(activeRow.totalAssetsCents)}</span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[var(--text-muted)]">Schulden</span>
                <span className="text-amber-700 dark:text-amber-300">
                  {formatCents(activeRow.totalDebtCents)}
                </span>
              </div>
            </div>
          </div>
        )}

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block w-full h-auto overflow-visible select-none"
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
                  className="fill-slate-500 dark:fill-zinc-400 text-[11px] tabular-nums"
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
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <path
            d={debtPath}
            fill="none"
            stroke="currentColor"
            className="text-amber-500/80 dark:text-amber-400/70"
            strokeWidth="1.8"
            strokeDasharray="4 4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <path
            d={netWorthPath}
            fill="none"
            stroke="currentColor"
            className="text-teal-600 dark:text-teal-400"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Vertical crosshair for active month */}
          {activeIdx !== null && activeRow && (
            <g className="pointer-events-none">
              <line
                x1={toX(activeIdx)}
                x2={toX(activeIdx)}
                y1={padTop}
                y2={padTop + plotH}
                stroke="currentColor"
                className="text-teal-600/40 dark:text-teal-400/40"
                strokeWidth="1.2"
                strokeDasharray="3 3"
              />
              <circle
                cx={toX(activeIdx)}
                cy={toY(activeRow.totalAssetsCents)}
                r="4"
                className="fill-emerald-500 stroke-[var(--surface)]"
                strokeWidth="1.5"
              />
              <circle
                cx={toX(activeIdx)}
                cy={toY(activeRow.totalDebtCents)}
                r="4"
                className="fill-amber-500 stroke-[var(--surface)]"
                strokeWidth="1.5"
              />
            </g>
          )}

          {rows.map((r, i) => {
            const cx = toX(i);
            const cy = toY(r.netWorthCents);
            const isActive = activeIdx === i;
            const showLabel =
              i === 0 || i === rows.length - 1 || i % xLabelStep === 0;
            const hitWidth = Math.max(16, stepX);
            return (
              <g key={r.month}>
                {isActive && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r="9"
                    className="fill-teal-500/20 pointer-events-none"
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isActive ? 5.5 : 3.5}
                  className={`transition-all ${
                    isActive
                      ? "fill-teal-600 dark:fill-teal-300 stroke-[var(--surface)]"
                      : "fill-teal-600 dark:fill-teal-400"
                  }`}
                  strokeWidth={isActive ? 2 : 0}
                />
                {/* Full-height hover/click target per month */}
                <rect
                  x={cx - hitWidth / 2}
                  y={padTop}
                  width={hitWidth}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(i)}
                  onClick={() => {
                    setPinnedMonth((prev) =>
                      prev === r.month ? null : r.month
                    );
                    onSelectMonth?.(r.month);
                  }}
                />
                {showLabel && (
                  <text
                    x={cx}
                    y={height - 6}
                    textAnchor={
                      i === 0 ? "start" : i === rows.length - 1 ? "end" : "middle"
                    }
                    className={`text-[11px] tabular-nums pointer-events-none ${
                      isActive
                        ? "fill-teal-700 dark:fill-teal-300 font-semibold"
                        : "fill-slate-500 dark:fill-zinc-400"
                    }`}
                  >
                    {formatShortMonth(r.month)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function NetWorthPanel({
  month,
  onMonthChange,
  refreshTick,
  focusFormTick = 0,
  onChanged,
}: {
  month: string;
  onMonthChange: (month: string) => void;
  refreshTick: number;
  focusFormTick?: number;
  onChanged: () => void;
}) {
  const [data, setData] = useState<NetWorthPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const formRef = useRef<HTMLFormElement | null>(null);
  const depotInputRef = useRef<HTMLInputElement | null>(null);
  const [formHighlighted, setFormHighlighted] = useState(false);

  const [formMonth, setFormMonth] = useState<string>(() =>
    getCurrentBerlinMonthKey()
  );
  const [depotInput, setDepotInput] = useState("");
  const [realEstateInput, setRealEstateInput] = useState("");
  const [cashTrInput, setCashTrInput] = useState("");
  const [cashN26Input, setCashN26Input] = useState("");
  const [cashComdirectInput, setCashComdirectInput] = useState("");
  const [cashPaypalInput, setCashPaypalInput] = useState("");
  const [cashPhysicalInput, setCashPhysicalInput] = useState("");
  const [kfwInput, setKfwInput] = useState("");
  const [studierendenwerkInput, setStudierendenwerkInput] = useState("");
  const [bafoegInput, setBafoegInput] = useState("");
  const [debtOtherInput, setDebtOtherInput] = useState("");
  const [depositsInput, setDepositsInput] = useState("");
  const [repaymentInput, setRepaymentInput] = useState("");
  const [inflationInput, setInflationInput] = useState("");
  const [avgExpensesInput, setAvgExpensesInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [showOptionalFields, setShowOptionalFields] = useState(false);

  const [saving, setSaving] = useState(false);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [confirmDeleteMonth, setConfirmDeleteMonth] = useState<string | null>(
    null
  );
  const [initializedMonth, setInitializedMonth] = useState(false);
  const monthRef = useRef(month);

  const populateFieldsFromSnapshot = useCallback(
    (existing: NetWorthSnapshotDTO | undefined) => {
      if (existing) {
        setDepotInput(centsToInput(existing.depotCents));
        setRealEstateInput(centsToInput(existing.realEstateSavingsCents));
        setCashTrInput(centsToInput(existing.cashTradeRepublicCents));
        setCashN26Input(centsToInput(existing.cashN26Cents));
        setCashComdirectInput(centsToInput(existing.cashComdirectCents));
        setCashPaypalInput(centsToInput(existing.cashPaypalCents));
        setCashPhysicalInput(centsToInput(existing.cashPhysicalCents));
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
        setDepositsInput(metricToInput(existing.depositsCents));
        setRepaymentInput(metricToInput(existing.debtRepaymentCents));
        setInflationInput(metricToInput(existing.inflationRateBp));
        setAvgExpensesInput(metricToInput(existing.avgMonthlyExpensesCents));
        setNoteInput(existing.note);
        if (existing.debtBafoegCents > 0 || existing.debtOtherCents > 0) {
          setShowOptionalFields(true);
        }
      } else {
        setDepotInput("");
        setRealEstateInput("");
        setCashTrInput("");
        setCashN26Input("");
        setCashComdirectInput("");
        setCashPaypalInput("");
        setCashPhysicalInput("");
        setKfwInput("");
        setStudierendenwerkInput("");
        setBafoegInput("");
        setDebtOtherInput("");
        setDepositsInput("");
        setRepaymentInput("");
        setInflationInput("");
        setAvgExpensesInput("");
        setNoteInput("");
      }
    },
    []
  );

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
        const currentMonthKey = getCurrentBerlinMonthKey();
        const latestExisting =
          payload.snapshots.length > 0
            ? payload.snapshots[payload.snapshots.length - 1]
            : null;
        const hasCurrentMonth = payload.snapshots.some(
          (s) => s.month === currentMonthKey
        );
        const target =
          monthRef.current !== currentMonthKey
            ? monthRef.current
            : payload.reminder.isDue
              ? payload.reminder.targetMonth
              : hasCurrentMonth || !latestExisting
                ? currentMonthKey
                : latestExisting.month;
        setFormMonth(target);
        populateFieldsFromSnapshot(
          payload.snapshots.find((s) => s.month === target)
        );
        setInitializedMonth(true);
      }
    } catch {
      setError("Offline oder Server nicht erreichbar.");
    } finally {
      setLoading(false);
    }
  }, [initializedMonth, populateFieldsFromSnapshot]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  useEffect(() => {
    if (focusFormTick <= 0) return;
    setFormHighlighted(true);
    const t1 = window.setTimeout(() => setFormHighlighted(false), 1800);
    const t2 = window.setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      depotInputRef.current?.focus({ preventScroll: true });
    }, 150);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [focusFormTick]);

  const snapshots = data?.snapshots ?? [];
  const latest = snapshots.length > 0 ? snapshots[snapshots.length - 1] : null;
  const currentSnapshot = useMemo(
    () => snapshots.find((s) => s.month === formMonth) ?? null,
    [snapshots, formMonth]
  );
  // Statistik oben: gewählter Monat, sonst der letzte Stand davor.
  const shownSnapshot = useMemo(
    () => [...snapshots].reverse().find((s) => s.month <= month) ?? null,
    [snapshots, month]
  );
  const reverseSnapshots = useMemo(
    () => [...snapshots].reverse(),
    [snapshots]
  );

  // Monatswechsel in der Kopfzeile (Pfeile, ⌘←/⌘→, Heute) ins Formular übernehmen.
  useEffect(() => {
    if (monthRef.current === month) return;
    monthRef.current = month;
    if (month === formMonth) return;
    setFormMonth(month);
    setFormMsg(null);
    setFormErr(null);
    populateFieldsFromSnapshot(snapshots.find((s) => s.month === month));
  }, [month, formMonth, snapshots, populateFieldsFromSnapshot]);

  function jumpToEntryForm(targetMonth: string) {
    handleMonthChange(targetMonth);

    setFormHighlighted(true);
    window.setTimeout(() => setFormHighlighted(false), 1800);

    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      window.setTimeout(() => {
        depotInputRef.current?.focus({ preventScroll: true });
      }, 250);
    });
  }

  function handleMonthChange(nextMonth: string) {
    // Leere oder halb getippte Werte des Monatsfelds ignorieren
    if (!/^20\d{2}-\d{2}$/.test(nextMonth)) return;
    setFormMonth(nextMonth);
    onMonthChange(nextMonth);
    setFormMsg(null);
    setFormErr(null);
    populateFieldsFromSnapshot(snapshots.find((s) => s.month === nextMonth));
  }

  const livePreview = useMemo(() => {
    const depot =
      parseOptionalEuroToCents(depotInput, currentSnapshot?.depotCents ?? 0) ??
      0;
    const realEstate =
      parseOptionalEuroToCents(
        realEstateInput,
        currentSnapshot?.realEstateSavingsCents ?? 0
      ) ?? 0;
    const cashTr =
      parseOptionalEuroToCents(
        cashTrInput,
        currentSnapshot?.cashTradeRepublicCents ?? 0
      ) ?? 0;
    const cashN26 =
      parseOptionalEuroToCents(
        cashN26Input,
        currentSnapshot?.cashN26Cents ?? 0
      ) ?? 0;
    const cashComdirect =
      parseOptionalEuroToCents(
        cashComdirectInput,
        currentSnapshot?.cashComdirectCents ?? 0
      ) ?? 0;
    const cashPaypal =
      parseOptionalEuroToCents(
        cashPaypalInput,
        currentSnapshot?.cashPaypalCents ?? 0
      ) ?? 0;
    const cashPhysical =
      parseOptionalEuroToCents(
        cashPhysicalInput,
        currentSnapshot?.cashPhysicalCents ?? 0
      ) ?? 0;
    const kfw =
      parseOptionalEuroToCents(kfwInput, currentSnapshot?.debtKfwCents ?? 0) ??
      0;
    const stud =
      parseOptionalEuroToCents(
        studierendenwerkInput,
        currentSnapshot?.debtStudierendenwerkCents ?? 0
      ) ?? 0;
    const bafoeg =
      parseOptionalEuroToCents(
        bafoegInput,
        currentSnapshot?.debtBafoegCents ?? 0
      ) ?? 0;
    const otherDebt =
      parseOptionalEuroToCents(
        debtOtherInput,
        currentSnapshot?.debtOtherCents ?? 0
      ) ?? 0;

    const liquid =
      cashTr + cashN26 + cashComdirect + cashPaypal + cashPhysical;
    const assets = depot + realEstate + liquid;
    const debt = kfw + stud + bafoeg + otherDebt;
    return { assets, liquid, debt, netWorth: assets - debt };
  }, [
    currentSnapshot,
    depotInput,
    realEstateInput,
    cashTrInput,
    cashN26Input,
    cashComdirectInput,
    cashPaypalInput,
    cashPhysicalInput,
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

    const depotCents = parseOptionalEuroToCents(
      depotInput,
      currentSnapshot?.depotCents ?? 0
    );
    const realEstateSavingsCents = parseOptionalEuroToCents(
      realEstateInput,
      currentSnapshot?.realEstateSavingsCents ?? 0
    );
    const cashTradeRepublicCents = parseOptionalEuroToCents(
      cashTrInput,
      currentSnapshot?.cashTradeRepublicCents ?? 0
    );
    const cashN26Cents = parseOptionalEuroToCents(
      cashN26Input,
      currentSnapshot?.cashN26Cents ?? 0
    );
    const cashComdirectCents = parseOptionalEuroToCents(
      cashComdirectInput,
      currentSnapshot?.cashComdirectCents ?? 0
    );
    const cashPaypalCents = parseOptionalEuroToCents(
      cashPaypalInput,
      currentSnapshot?.cashPaypalCents ?? 0
    );
    const cashPhysicalCents = parseOptionalEuroToCents(
      cashPhysicalInput,
      currentSnapshot?.cashPhysicalCents ?? 0
    );
    const debtKfwCents = parseOptionalEuroToCents(
      kfwInput,
      currentSnapshot?.debtKfwCents ?? 0
    );
    const debtStudierendenwerkCents = parseOptionalEuroToCents(
      studierendenwerkInput,
      currentSnapshot?.debtStudierendenwerkCents ?? 0
    );
    const debtBafoegCents = parseOptionalEuroToCents(
      bafoegInput,
      currentSnapshot?.debtBafoegCents ?? 0
    );
    const debtOtherCents = parseOptionalEuroToCents(
      debtOtherInput,
      currentSnapshot?.debtOtherCents ?? 0
    );

    if (
      depotCents === null ||
      realEstateSavingsCents === null ||
      cashTradeRepublicCents === null ||
      cashN26Cents === null ||
      cashComdirectCents === null ||
      cashPaypalCents === null ||
      cashPhysicalCents === null ||
      debtKfwCents === null ||
      debtStudierendenwerkCents === null ||
      debtBafoegCents === null ||
      debtOtherCents === null
    ) {
      setFormErr("Bitte gültige Euro-Beträge eingeben (z. B. 96.290,00).");
      return;
    }

    const depositsCents = parseMetricInput(
      depositsInput,
      currentSnapshot?.depositsCents ?? null,
      true
    );
    const debtRepaymentCents = parseMetricInput(
      repaymentInput,
      currentSnapshot?.debtRepaymentCents ?? null
    );
    const inflationRateBp = parseMetricInput(
      inflationInput,
      currentSnapshot?.inflationRateBp ?? null,
      true
    );
    const avgMonthlyExpensesCents = parseMetricInput(
      avgExpensesInput,
      currentSnapshot?.avgMonthlyExpensesCents ?? null
    );
    if (
      depositsCents === undefined ||
      debtRepaymentCents === undefined ||
      inflationRateBp === undefined ||
      avgMonthlyExpensesCents === undefined
    ) {
      setFormErr(
        "Bitte gültige Kennzahlen eingeben (z. B. Einzahlungen −450,00, Inflation 2,6)."
      );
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
          cashTradeRepublicCents,
          cashN26Cents,
          cashComdirectCents,
          cashPaypalCents,
          cashPhysicalCents,
          cashOtherCents: 0,
          debtKfwCents,
          debtStudierendenwerkCents,
          debtBafoegCents,
          debtOtherCents,
          depositsCents,
          debtRepaymentCents,
          inflationRateBp,
          avgMonthlyExpensesCents,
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
            Laufende Monatsendstände für Depot, Immobiliensparkonto, Konten
            (N26, comdirect, PayPal, Trade Republic), Bargeld und Schulden.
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
                Bitte Stände für Depot, Immobiliensparkonto, Konten, Bargeld
                sowie KfW & Studierendenwerk eintragen.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => jumpToEntryForm(reminder.targetMonth)}
            className="rounded-xl bg-amber-600 text-white px-3.5 py-2 text-xs font-medium hover:bg-amber-700 shrink-0 cursor-pointer"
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

      {/* Statistik des gewählten Monats */}
      {snapshots.length > 0 && (
        <section className="space-y-3" aria-live="polite">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className="text-sm font-semibold capitalize">
              {formatBerlinMonthLabel(shownSnapshot?.month ?? month)}
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              {!shownSnapshot
                ? `Kein Stand vorhanden. Die Historie beginnt im ${formatBerlinMonthLabel(snapshots[0].month)}.`
                : shownSnapshot.month === month
                  ? `Stand ${formatDateDe(shownSnapshot.recordedAt)}`
                  : `Letzter Stand, für ${formatBerlinMonthLabel(month)} ist noch nichts eingetragen.`}
            </p>
          </div>
          {shownSnapshot && <MonthStats row={shownSnapshot} />}
        </section>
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
          <NetWorthTrendChart
            rows={snapshots}
            selectedMonth={shownSnapshot?.month ?? null}
            onSelectMonth={(m) => handleMonthChange(m)}
          />
        )}
      </section>

      {/* Month-end Manual Entry Form */}
      <form
        ref={formRef}
        id="net-worth-entry-form"
        onSubmit={handleSave}
        className={`scroll-mt-24 rounded-2xl border bg-[var(--surface)] p-5 space-y-5 transition-all ${
          formHighlighted
            ? "border-teal-500 ring-2 ring-teal-500/40"
            : "border-[var(--border)]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">
              {editingExisting
                ? `Monatsstand bearbeiten (${formatBerlinMonthLabel(formMonth)})`
                : `Monatsendstand eintragen (${formatBerlinMonthLabel(formMonth)})`}
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Stichtag: {formatDateDe(getMonthEndDateString(formMonth))} ·
              Manuelle Erfassung zum Monatsende.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!editingExisting && latest && (
              <button
                type="button"
                onClick={() => populateFieldsFromSnapshot(latest)}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)]"
              >
                Werte aus {formatShortMonth(latest.month)} übernehmen
              </button>
            )}
            <label className="text-xs text-[var(--text-muted)]">Monat</label>
            <input
              type="month"
              value={formMonth}
              onChange={(e) => handleMonthChange(e.target.value)}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs tabular-nums"
            />
          </div>
        </div>

        {/* Section 1: Anlagen & Sparen */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Anlagen & Sparen
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Depot (Trade Republic) (€)
              </label>
              <input
                ref={depotInputRef}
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
                Immobiliensparkonto (Scalable Capital) (€)
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder={
                  latest
                    ? centsToInput(latest.realEstateSavingsCents)
                    : "z. B. 105,02"
                }
                value={realEstateInput}
                onChange={(e) => setRealEstateInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Konten & Bargeld */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Konten & Bargeld
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                N26 (€)
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder={
                  latest ? centsToInput(latest.cashN26Cents) : "z. B. 3.681,86"
                }
                value={cashN26Input}
                onChange={(e) => setCashN26Input(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                comdirect (€)
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder={
                  latest
                    ? centsToInput(latest.cashComdirectCents)
                    : "z. B. 309,28"
                }
                value={cashComdirectInput}
                onChange={(e) => setCashComdirectInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Verrechnungskonto Trade Republic (€)
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder={
                  latest
                    ? centsToInput(latest.cashTradeRepublicCents)
                    : "z. B. 12,46"
                }
                value={cashTrInput}
                onChange={(e) => setCashTrInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                PayPal (€)
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder={
                  latest ? centsToInput(latest.cashPaypalCents) : "0,00"
                }
                value={cashPaypalInput}
                onChange={(e) => setCashPaypalInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Bargeld (€)
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder={
                  latest
                    ? centsToInput(latest.cashPhysicalCents)
                    : "z. B. 385,00"
                }
                value={cashPhysicalInput}
                onChange={(e) => setCashPhysicalInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>
          </div>
        </div>

        {/* Section 3: Schulden */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Schulden
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
        </div>

        {/* Section 4: Kennzahlen */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Kennzahlen des Monats
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Einzahlungen ins Depot (€)
              </label>
              <input
                type="text"
                inputMode="text"
                placeholder="z. B. 50,00 oder −450,00"
                value={depositsInput}
                onChange={(e) => setDepositsInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Tilgung (€)
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder="z. B. 585,42"
                value={repaymentInput}
                onChange={(e) => setRepaymentInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Inflationsrate (%)
              </label>
              <input
                type="text"
                inputMode="text"
                placeholder="z. B. 2,6"
                value={inflationInput}
                onChange={(e) => setInflationInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Ø Monatsausgaben (€)
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder="z. B. 2.821,13"
                value={avgExpensesInput}
                onChange={(e) => setAvgExpensesInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>
          </div>
        </div>

        {/* Optional Legacy Debts & Note */}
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
            Altschulden & Notiz (optional)
          </button>

          {showOptionalFields && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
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
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border)]">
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
                <th className="py-2.5 px-3 text-left font-medium">Monat</th>
                <th className="py-2.5 px-2.5 text-right font-medium">Depot</th>
                <th className="py-2.5 px-2.5 text-right font-medium">
                  Immo-Spar
                </th>
                <th className="py-2.5 px-2.5 text-right font-medium">N26</th>
                <th className="py-2.5 px-2.5 text-right font-medium">
                  comdirect
                </th>
                <th className="py-2.5 px-2.5 text-right font-medium">PayPal</th>
                <th className="py-2.5 px-2.5 text-right font-medium">
                  Bargeld
                </th>
                <th className="py-2.5 px-2.5 text-right font-medium">
                  TR Verrechnung
                </th>
                <th className="py-2.5 px-2.5 text-right font-medium">
                  Schulden
                </th>
                <th className="py-2.5 px-2.5 text-right font-medium">
                  Nettovermögen
                </th>
                <th className="py-2.5 px-2.5 text-right font-medium">
                  Δ Vorm.
                </th>
                <th className="py-2.5 px-3 text-right font-medium">Aktion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {reverseSnapshots.map((row) => (
                <tr
                  key={row.month}
                  className="hover:bg-[var(--surface-muted)]/40 transition-colors"
                >
                  <td className="py-2.5 px-3 font-medium whitespace-nowrap">
                    <div>{formatShortMonth(row.month)}</div>
                    <div className="text-[10px] text-[var(--text-muted)] font-normal">
                      {formatDateDe(row.recordedAt)}
                    </div>
                  </td>
                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                    {formatCents(row.depotCents)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                    {formatCents(row.realEstateSavingsCents)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                    {formatCents(row.cashN26Cents)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                    {formatCents(row.cashComdirectCents)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                    {formatCents(row.cashPaypalCents)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                    {formatCents(row.cashPhysicalCents)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                    {formatCents(row.cashTradeRepublicCents)}
                  </td>
                  <td
                    className="py-2.5 px-2.5 text-right whitespace-nowrap text-amber-700 dark:text-amber-300 font-medium"
                    title={`KfW: ${formatCents(row.debtKfwCents)} · Studierendenwerk: ${formatCents(row.debtStudierendenwerkCents)}${row.debtBafoegCents > 0 ? ` · BAföG: ${formatCents(row.debtBafoegCents)}` : ""}${row.debtOtherCents > 0 ? ` · Sonstige: ${formatCents(row.debtOtherCents)}` : ""}`}
                  >
                    {formatCents(row.totalDebtCents)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap font-semibold text-teal-700 dark:text-teal-300">
                    {formatCents(row.netWorthCents)}
                  </td>
                  <td
                    className={`py-2.5 px-2.5 text-right whitespace-nowrap ${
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
                        onClick={() => jumpToEntryForm(row.month)}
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
