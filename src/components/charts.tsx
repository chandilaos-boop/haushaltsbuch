"use client";

import { formatCents } from "@/lib/finance/money";
import type {
  CategoryBreakdownItem,
  DailyExpensePoint,
} from "@/lib/finance/summary";

const NICE_EUR_STEPS = [
  10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 25000,
];

function computeNiceYAxis(rawMaxCents: number): {
  maxCents: number;
  ticksCents: number[];
} {
  const rawMaxEur = Math.max(10, rawMaxCents / 100);
  const stepEur =
    NICE_EUR_STEPS.find((s) => Math.ceil(rawMaxEur / s) <= 6) ??
    Math.ceil(rawMaxEur / 5 / 1000) * 1000;
  const maxEur = Math.ceil(rawMaxEur / stepEur) * stepEur;
  const ticksCents: number[] = [];
  for (let v = 0; v <= maxEur; v += stepEur) {
    ticksCents.push(v * 100);
  }
  return { maxCents: maxEur * 100, ticksCents };
}

function formatAxisEuro(cents: number): string {
  return `${new Intl.NumberFormat("de-DE", {
    maximumFractionDigits: 0,
  }).format(Math.round(cents / 100))} €`;
}

export function DailySpendingChart({
  data,
  budgetCents,
}: {
  data: DailyExpensePoint[];
  budgetCents: number | null;
}) {
  if (data.length === 0) {
    return (
      <p className="text-sm text-[var(--text-muted)] py-8 text-center">
        Noch keine Ausgaben in diesem Monat.
      </p>
    );
  }

  const maxDaily = Math.max(
    1000,
    ...data.map((d) => Math.max(0, d.netExpenseCents))
  );
  const rawMaxCum = Math.max(
    budgetCents ?? 0,
    ...data.map((d) => Math.max(0, d.cumulativeNetExpenseCents)),
    1000
  );
  const { maxCents: maxCum, ticksCents } = computeNiceYAxis(rawMaxCum);

  const width = 580;
  const height = 210;
  const padLeft = 58;
  const padRight = 12;
  const padTop = 14;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const points = data.map((d, idx) => {
    const x =
      padLeft +
      (data.length > 1 ? (idx / (data.length - 1)) * plotW : plotW / 2);
    const y =
      padTop +
      plotH -
      (Math.max(0, d.cumulativeNetExpenseCents) / maxCum) * plotH;
    return { x, y, ...d };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const budgetY =
    budgetCents !== null
      ? padTop + plotH - (budgetCents / maxCum) * plotH
      : null;

  const xTickDays = [1, 10, 20, data.length].filter(
    (d, i, arr) => d <= data.length && arr.indexOf(d) === i
  );

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-52 overflow-visible"
        role="img"
        aria-label="Kumulierter Ausgabenverlauf im Monat"
      >
        {/* Horizontal grid + Y-axis labels */}
        {ticksCents.map((tickCents) => {
          const y = padTop + plotH - (tickCents / maxCum) * plotH;
          return (
            <g key={tickCents}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="currentColor"
                className={
                  tickCents === 0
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
                {formatAxisEuro(tickCents)}
              </text>
            </g>
          );
        })}

        {/* Daily bars (subtle background) */}
        {points.map((p) => {
          if (p.netExpenseCents <= 0) return null;
          const barH = (p.netExpenseCents / maxDaily) * (plotH * 0.45);
          return (
            <rect
              key={p.day}
              x={p.x - 3}
              y={padTop + plotH - barH}
              width="6"
              height={barH}
              rx="2"
              className="fill-teal-500/20 dark:fill-teal-400/20"
            >
              <title>
                Tag {p.day}: {formatCents(p.netExpenseCents)} (Gesamt:{" "}
                {formatCents(p.cumulativeNetExpenseCents)})
              </title>
            </rect>
          );
        })}

        {/* Area & cumulative line */}
        <path d={areaPath} className="fill-teal-500/10 dark:fill-teal-400/10" />
        <path
          d={linePath}
          fill="none"
          stroke="currentColor"
          className="text-teal-600 dark:text-teal-400"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Budget reference line */}
        {budgetY !== null && (
          <g>
            <line
              x1={padLeft}
              x2={width - padRight}
              y1={budgetY}
              y2={budgetY}
              stroke="currentColor"
              className="text-amber-500 dark:text-amber-400"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            <text
              x={width - padRight}
              y={Math.max(12, budgetY - 5)}
              textAnchor="end"
              className="fill-amber-600 dark:fill-amber-400 text-[10px] font-medium"
            >
              Budget {formatCents(budgetCents!)}
            </text>
          </g>
        )}

        {/* X-axis day labels aligned with plotted points */}
        {xTickDays.map((day) => {
          const pt = points[day - 1];
          if (!pt) return null;
          const anchor =
            day === 1 ? "start" : day === data.length ? "end" : "middle";
          return (
            <text
              key={day}
              x={pt.x}
              y={height - 4}
              textAnchor={anchor}
              className="fill-slate-500 dark:fill-zinc-400 text-[10px] tabular-nums"
            >
              {day}.
            </text>
          );
        })}
      </svg>
    </div>
  );
}

export function CategoryBreakdownList({
  items,
}: {
  items: CategoryBreakdownItem[];
}) {
  const positiveItems = items.filter((i) => i.netExpenseCents > 0);
  const total = positiveItems.reduce((acc, i) => acc + i.netExpenseCents, 0);

  if (positiveItems.length === 0) {
    return (
      <p className="text-sm text-[var(--text-muted)] py-6 text-center">
        Keine Nettoausgaben in Kategorien vorhanden.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {positiveItems.map((item) => {
        const pct = total > 0 ? Math.round((item.netExpenseCents / total) * 100) : 0;
        return (
          <div key={item.categoryId ?? "__uncat__"} className="space-y-1">
            <div className="flex items-center justify-between text-sm gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span className="truncate font-medium">{item.categoryName}</span>
                {!item.isBudgetRelevant && (
                  <span className="text-[10px] rounded px-1.5 py-0.5 bg-[var(--surface-muted)] text-[var(--text-muted)]">
                    nicht budgetrelevant
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                <span className="text-xs text-[var(--text-muted)]">{pct}%</span>
                <span className="font-medium">
                  {formatCents(item.netExpenseCents)}
                </span>
              </div>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--surface-muted)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.max(2, pct)}%`,
                  backgroundColor: item.color,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
