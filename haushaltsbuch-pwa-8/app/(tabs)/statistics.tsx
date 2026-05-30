import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
} from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useAppData } from "@/lib/app-context";
import { themeColors } from "@/theme.config";
import {
  formatCurrency,
  filterTransactionsByMonth,
  sumByType,
  getLast6Months,
} from "@/lib/helpers";
import { IconSymbol } from "@/components/ui/icon-symbol";
import Svg, { G, Path, Circle, Rect, Text as SvgText } from "react-native-svg";

type Period = "month" | "quarter" | "year";

function polarToCartesian(cx: number, cy: number, r: number, angle: number) {
  const rad = ((angle - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? "0" : "1";
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} L ${cx} ${cy} Z`;
}

export default function StatisticsScreen() {
  const colors = useColors();
  const { data } = useAppData();

  const now = new Date();
  const [period, setPeriod] = useState<Period>("month");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  const scheme = colors.background === '#F9FAFB' ? 'light' : 'dark';
  const incomeColor = themeColors.income[scheme];
  const expenseColor = themeColors.expense[scheme];

  // Get transactions for the selected period
  const periodTransactions = useMemo(() => {
    if (period === "month") {
      return filterTransactionsByMonth(data.transactions, year, month);
    } else if (period === "quarter") {
      const startMonth = Math.floor((month - 1) / 3) * 3 + 1;
      const txs = [];
      for (let m = startMonth; m < startMonth + 3; m++) {
        txs.push(...filterTransactionsByMonth(data.transactions, year, m));
      }
      return txs;
    } else {
      // year
      const txs = [];
      for (let m = 1; m <= 12; m++) {
        txs.push(...filterTransactionsByMonth(data.transactions, year, m));
      }
      return txs;
    }
  }, [data.transactions, period, year, month]);

  const { income, expense } = useMemo(() => sumByType(periodTransactions), [periodTransactions]);
  const balance = income - expense;

  // Category breakdown for expenses
  const categoryBreakdown = useMemo(() => {
    const expenseTxs = periodTransactions.filter((t) => t.type === "expense");
    const map: Record<string, number> = {};
    expenseTxs.forEach((t) => {
      map[t.categoryId] = (map[t.categoryId] ?? 0) + t.amount;
    });
    return Object.entries(map)
      .map(([catId, amount]) => ({
        catId,
        amount,
        cat: data.categories.find((c) => c.id === catId),
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);
  }, [periodTransactions, data.categories]);

  const totalExpense = categoryBreakdown.reduce((s, c) => s + c.amount, 0);

  // Pie chart
  const PIE_R = 80;
  const PIE_CX = 100;
  const PIE_CY = 100;
  let currentAngle = 0;
  const pieSlices = categoryBreakdown.map((item) => {
    const pct = totalExpense > 0 ? item.amount / totalExpense : 0;
    const angle = pct * 360;
    const path = describeArc(PIE_CX, PIE_CY, PIE_R, currentAngle, currentAngle + angle);
    currentAngle += angle;
    return { ...item, pct, path };
  });

  // Bar chart (last 6 months)
  const last6 = useMemo(() => getLast6Months(), []);
  const barData = useMemo(() => {
    return last6.map((m) => {
      const txs = filterTransactionsByMonth(data.transactions, m.year, m.month);
      const { income: inc, expense: exp } = sumByType(txs);
      return { ...m, income: inc, expense: exp };
    });
  }, [data.transactions, last6]);
  const maxBar = Math.max(...barData.map((d) => Math.max(d.income, d.expense)), 1);

  const BAR_H = 100;
  const BAR_W = 16;
  const BAR_GAP = 6;
  const GROUP_W = BAR_W * 2 + BAR_GAP + 14;

  const prevMonth = () => {
    if (month === 1) { setMonth(12); setYear(y => y - 1); }
    else setMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (month === 12) { setMonth(1); setYear(y => y + 1); }
    else setMonth(m => m + 1);
  };

  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("de-DE", {
    month: "long",
    year: "numeric",
  });

  const styles = StyleSheet.create({
    scrollContent: {
      paddingHorizontal: 20,
      paddingTop: 16,
      paddingBottom: 40,
    },
    title: {
      fontSize: 28,
      fontWeight: "700",
      color: colors.foreground,
      marginBottom: 16,
    },
    periodRow: {
      flexDirection: "row",
      backgroundColor: colors.background,
      borderRadius: 12,
      padding: 4,
      marginBottom: 16,
    },
    periodBtn: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: 10,
      alignItems: "center",
    },
    periodBtnText: {
      fontSize: 13,
      fontWeight: "600",
    },
    monthRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 16,
    },
    monthLabel: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.foreground,
    },
    monthBtn: {
      padding: 8,
    },
    summaryRow: {
      flexDirection: "row",
      gap: 10,
      marginBottom: 20,
    },
    summaryCard: {
      flex: 1,
      borderRadius: 14,
      padding: 14,
      alignItems: "center",
    },
    summaryLabel: {
      fontSize: 11,
      fontWeight: "600",
      textTransform: "uppercase",
      letterSpacing: 0.5,
      marginBottom: 4,
    },
    summaryAmount: {
      fontSize: 18,
      fontWeight: "700",
    },
    sectionTitle: {
      fontSize: 17,
      fontWeight: "700",
      color: colors.foreground,
      marginBottom: 12,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 16,
      marginBottom: 16,
    },
    pieRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
    },
    legendList: {
      flex: 1,
    },
    legendItem: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 8,
      gap: 8,
    },
    legendDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
    },
    legendName: {
      fontSize: 12,
      color: colors.foreground,
      flex: 1,
    },
    legendPct: {
      fontSize: 12,
      color: colors.muted,
      fontWeight: "600",
    },
    emptyPie: {
      alignItems: "center",
      paddingVertical: 24,
    },
    emptyText: {
      color: colors.muted,
      fontSize: 14,
    },
    chartLegend: {
      flexDirection: "row",
      gap: 16,
      marginTop: 8,
      justifyContent: "center",
    },
    chartLegendItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    chartLegendDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
    },
    chartLegendText: {
      fontSize: 12,
      color: colors.muted,
    },
  });

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Auswertung</Text>

        {/* Period Selector */}
        <View style={styles.periodRow}>
          {(["month", "quarter", "year"] as Period[]).map((p) => (
            <Pressable
              key={p}
              style={[styles.periodBtn, period === p && { backgroundColor: colors.primary }]}
              onPress={() => setPeriod(p)}
            >
              <Text style={[styles.periodBtnText, { color: period === p ? "#fff" : colors.muted }]}>
                {p === "month" ? "Monat" : p === "quarter" ? "Quartal" : "Jahr"}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Month Navigation (only for month period) */}
        {period === "month" && (
          <View style={styles.monthRow}>
            <Pressable style={styles.monthBtn} onPress={prevMonth}>
              <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
            </Pressable>
            <Text style={styles.monthLabel}>{monthLabel}</Text>
            <Pressable style={styles.monthBtn} onPress={nextMonth}>
              <IconSymbol name="chevron.right" size={20} color={colors.foreground} />
            </Pressable>
          </View>
        )}

        {/* Summary */}
        <View style={styles.summaryRow}>
          <View style={[styles.summaryCard, { backgroundColor: incomeColor + "18" }]}>
            <Text style={[styles.summaryLabel, { color: incomeColor }]}>Einnahmen</Text>
            <Text style={[styles.summaryAmount, { color: incomeColor }]}>
              {formatCurrency(income, data.settings.currencySymbol)}
            </Text>
          </View>
          <View style={[styles.summaryCard, { backgroundColor: expenseColor + "18" }]}>
            <Text style={[styles.summaryLabel, { color: expenseColor }]}>Ausgaben</Text>
            <Text style={[styles.summaryAmount, { color: expenseColor }]}>
              {formatCurrency(expense, data.settings.currencySymbol)}
            </Text>
          </View>
          <View style={[styles.summaryCard, { backgroundColor: (balance >= 0 ? incomeColor : expenseColor) + "18" }]}>
            <Text style={[styles.summaryLabel, { color: balance >= 0 ? incomeColor : expenseColor }]}>Saldo</Text>
            <Text style={[styles.summaryAmount, { color: balance >= 0 ? incomeColor : expenseColor }]}>
              {balance >= 0 ? "+" : ""}{formatCurrency(balance, data.settings.currencySymbol)}
            </Text>
          </View>
        </View>

        {/* Pie Chart */}
        <Text style={styles.sectionTitle}>Ausgaben nach Kategorie</Text>
        <View style={styles.card}>
          {categoryBreakdown.length === 0 ? (
            <View style={styles.emptyPie}>
              <Text style={styles.emptyText}>Keine Ausgaben im Zeitraum</Text>
            </View>
          ) : (
            <View style={styles.pieRow}>
              <Svg width={200} height={200}>
                {pieSlices.map((slice, i) => (
                  <Path
                    key={i}
                    d={slice.path}
                    fill={slice.cat?.color ?? "#888"}
                    stroke={colors.surface}
                    strokeWidth={2}
                  />
                ))}
                <Circle cx={PIE_CX} cy={PIE_CY} r={40} fill={colors.surface} />
                <SvgText
                  x={PIE_CX}
                  y={PIE_CY + 5}
                  textAnchor="middle"
                  fontSize={12}
                  fill={colors.muted}
                >
                  Ausgaben
                </SvgText>
              </Svg>
              <View style={styles.legendList}>
                {pieSlices.map((slice, i) => (
                  <View key={i} style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: slice.cat?.color ?? "#888" }]} />
                    <Text style={styles.legendName} numberOfLines={1}>
                      {slice.cat?.emoji} {slice.cat?.name ?? "Sonstiges"}
                    </Text>
                    <Text style={styles.legendPct}>{(slice.pct * 100).toFixed(0)}%</Text>
                  </View>
                ))}
              </View>
            </View>
          )}
        </View>

        {/* Bar Chart */}
        <Text style={styles.sectionTitle}>Monatsverlauf</Text>
        <View style={[styles.card, { alignItems: "center" }]}>
          <Svg width={GROUP_W * 6 + 8} height={BAR_H + 20}>
            {barData.map((d, i) => {
              const x = i * GROUP_W + 4;
              const incH = Math.max((d.income / maxBar) * BAR_H, 2);
              const expH = Math.max((d.expense / maxBar) * BAR_H, 2);
              return (
                <React.Fragment key={d.label}>
                  <Rect
                    x={x}
                    y={BAR_H - incH}
                    width={BAR_W}
                    height={incH}
                    rx={4}
                    fill={incomeColor + "CC"}
                  />
                  <Rect
                    x={x + BAR_W + BAR_GAP}
                    y={BAR_H - expH}
                    width={BAR_W}
                    height={expH}
                    rx={4}
                    fill={expenseColor + "CC"}
                  />
                  <SvgText
                    x={x + BAR_W}
                    y={BAR_H + 14}
                    textAnchor="middle"
                    fontSize={10}
                    fill={colors.muted}
                  >
                    {d.label}
                  </SvgText>
                </React.Fragment>
              );
            })}
          </Svg>
          <View style={styles.chartLegend}>
            <View style={styles.chartLegendItem}>
              <View style={[styles.chartLegendDot, { backgroundColor: incomeColor }]} />
              <Text style={styles.chartLegendText}>Einnahmen</Text>
            </View>
            <View style={styles.chartLegendItem}>
              <View style={[styles.chartLegendDot, { backgroundColor: expenseColor }]} />
              <Text style={styles.chartLegendText}>Ausgaben</Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}
