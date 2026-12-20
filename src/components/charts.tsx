"use client";

import { formatCents } from "@/lib/finance/money";
import type {
  CategoryBreakdownItem,
  DailyExpensePoint,
} from "@/lib/finance/summary";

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
  const maxCum = Math.max(
    budgetCents ?? 0,
    ...data.map((d) => Math.max(0, d.cumulativeNetExpenseCents)),
    1000
  );

  const width = 560;
  const height = 180;
  const padX = 12;
  const padY = 16;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const points = data.map((d, idx) => {
    const x =
      padX + (data.length > 1 ? (idx / (data.length - 1)) * plotW : plotW / 2);
    const y =
      padY + plotH - (Math.max(0, d.cumulativeNetExpenseCents) / maxCum) * plotH;
    return { x, y, ...d };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padY + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padY + plotH).toFixed(1)} Z`;

  const budgetY =
    budgetCents !== null
      ? padY + plotH - (budgetCents / maxCum) * plotH
      : null;

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-44 overflow-visible"
        role="img"
        aria-label="Kumulierter Ausgabenverlauf im Monat"
      >
        {/* Subtle horizontal grid */}
        {[0.25, 0.5, 0.75, 1].map((f) => {
          const y = padY + plotH * (1 - f);
          return (
            <line
              key={f}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="currentColor"
              className="text-slate-200 dark:text-zinc-800"
              strokeWidth="1"
            />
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
              y={padY + plotH - barH}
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
              x1={padX}
              x2={width - padX}
              y1={budgetY}
              y2={budgetY}
              stroke="currentColor"
              className="text-amber-500 dark:text-amber-400"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            <text
              x={width - padX}
              y={Math.max(12, budgetY - 5)}
              textAnchor="end"
              className="fill-amber-600 dark:fill-amber-400 text-[10px] font-medium"
            >
              Budget {formatCents(budgetCents!)}
            </text>
          </g>
        )}
      </svg>

      <div className="flex justify-between text-[11px] text-[var(--text-muted)] mt-1 px-1 tabular-nums">
        <span>1.</span>
        <span>10.</span>
        <span>20.</span>
        <span>{data.length}.</span>
      </div>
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
