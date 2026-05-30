import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  Platform,
  FlatList,
} from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useAppData } from "@/lib/app-context";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { AddTransactionSheet } from "@/components/add-transaction-sheet";
import { VoiceInputSheet } from "@/components/voice-input-sheet";
import { themeColors } from "@/theme.config";
import {
  formatCurrency,
  formatDate,
  filterTransactionsByMonth,
  sumByType,
  getLast6Months,
} from "@/lib/helpers";
import { Transaction } from "@/lib/types";
import Svg, { Rect, Text as SvgText } from "react-native-svg";
import * as Haptics from "expo-haptics";

export default function HomeScreen() {
  const colors = useColors();
  const { data, isLoading } = useAppData();

  const now = new Date();
  const [showAdd, setShowAdd] = useState(false);
  const [showVoice, setShowVoice] = useState(false);
  const [voicePrefill, setVoicePrefill] = useState<{
    amount?: number;
    type?: "income" | "expense";
    categoryId?: string;
    note?: string;
  } | undefined>(undefined);

  const scheme = colors.background === '#F9FAFB' ? 'light' : 'dark';
  const incomeColor = themeColors.income[scheme];
  const expenseColor = themeColors.expense[scheme];

  const currentMonthTx = useMemo(
    () => filterTransactionsByMonth(data.transactions, now.getFullYear(), now.getMonth() + 1),
    [data.transactions]
  );

  const { income, expense } = useMemo(() => sumByType(currentMonthTx), [currentMonthTx]);
  const balance = income - expense;

  const recentTx = useMemo(
    () => [...data.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5),
    [data.transactions]
  );

  const last6 = useMemo(() => getLast6Months(), []);
  const chartData = useMemo(() => {
    return last6.map((m) => {
      const txs = filterTransactionsByMonth(data.transactions, m.year, m.month);
      const { income: inc, expense: exp } = sumByType(txs);
      return { ...m, income: inc, expense: exp };
    });
  }, [data.transactions, last6]);

  const maxVal = useMemo(
    () => Math.max(...chartData.map((d) => Math.max(d.income, d.expense)), 1),
    [chartData]
  );

  const getCategoryById = (id: string) => data.categories.find((c) => c.id === id);

  const handleVoiceResult = (result: {
    transcribedText: string;
    amount: number;
    type: "income" | "expense";
    categoryId: string;
    note: string;
  }) => {
    setVoicePrefill(result);
    setShowVoice(false);
    setShowAdd(true);
  };

  const CHART_W = 320;
  const CHART_H = 100;
  const BAR_W = 18;
  const GAP = 8;
  const GROUP_W = BAR_W * 2 + GAP + 12;

  const styles = StyleSheet.create({
    scrollContent: {
      paddingHorizontal: 20,
      paddingTop: 16,
      paddingBottom: 120,
    },
    greeting: {
      fontSize: 14,
      color: colors.muted,
      marginBottom: 2,
    },
    title: {
      fontSize: 28,
      fontWeight: "700",
      color: colors.foreground,
      marginBottom: 20,
    },
    balanceCard: {
      borderRadius: 20,
      padding: 20,
      marginBottom: 16,
    },
    balanceLabel: {
      fontSize: 13,
      fontWeight: "600",
      color: "rgba(255,255,255,0.75)",
      textTransform: "uppercase",
      letterSpacing: 0.5,
      marginBottom: 4,
    },
    balanceAmount: {
      fontSize: 40,
      fontWeight: "800",
      color: "#fff",
      marginBottom: 16,
    },
    balanceRow: {
      flexDirection: "row",
      gap: 16,
    },
    balanceItem: {
      flex: 1,
    },
    balanceItemLabel: {
      fontSize: 11,
      color: "rgba(255,255,255,0.7)",
      textTransform: "uppercase",
      letterSpacing: 0.3,
      marginBottom: 2,
    },
    balanceItemAmount: {
      fontSize: 17,
      fontWeight: "700",
      color: "#fff",
    },
    sectionTitle: {
      fontSize: 17,
      fontWeight: "700",
      color: colors.foreground,
      marginBottom: 12,
    },
    chartCard: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 16,
      marginBottom: 16,
      alignItems: "center",
    },
    chartLegend: {
      flexDirection: "row",
      gap: 16,
      marginTop: 8,
    },
    legendItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    legendDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
    },
    legendText: {
      fontSize: 12,
      color: colors.muted,
    },
    recentCard: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      overflow: "hidden",
      marginBottom: 16,
    },
    txItem: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    txIconBg: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: "center",
      justifyContent: "center",
      marginRight: 12,
    },
    txInfo: {
      flex: 1,
    },
    txNote: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.foreground,
    },
    txMeta: {
      fontSize: 12,
      color: colors.muted,
      marginTop: 1,
    },
    txAmount: {
      fontSize: 15,
      fontWeight: "700",
    },
    emptyText: {
      textAlign: "center",
      color: colors.muted,
      paddingVertical: 24,
      fontSize: 14,
    },
    fabRow: {
      position: "absolute",
      bottom: 90,
      right: 20,
      flexDirection: "column",
      gap: 12,
      alignItems: "flex-end",
    },
    fab: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.25,
      shadowRadius: 6,
      elevation: 6,
    },
    fabSmall: {
      width: 48,
      height: 48,
      borderRadius: 24,
    },
  });

  const monthLabel = now.toLocaleDateString("de-DE", { month: "long", year: "numeric" });

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.greeting}>{monthLabel}</Text>
        <Text style={styles.title}>Übersicht</Text>

        {/* Balance Card */}
        <View style={[styles.balanceCard, { backgroundColor: balance >= 0 ? incomeColor : expenseColor }]}>
          <Text style={styles.balanceLabel}>Saldo</Text>
          <Text style={styles.balanceAmount}>
            {balance >= 0 ? "+" : ""}
            {formatCurrency(balance, data.settings.currencySymbol)}
          </Text>
          <View style={styles.balanceRow}>
            <View style={styles.balanceItem}>
              <Text style={styles.balanceItemLabel}>↑ Einnahmen</Text>
              <Text style={styles.balanceItemAmount}>
                {formatCurrency(income, data.settings.currencySymbol)}
              </Text>
            </View>
            <View style={styles.balanceItem}>
              <Text style={styles.balanceItemLabel}>↓ Ausgaben</Text>
              <Text style={styles.balanceItemAmount}>
                {formatCurrency(expense, data.settings.currencySymbol)}
              </Text>
            </View>
          </View>
        </View>

        {/* Bar Chart */}
        <Text style={styles.sectionTitle}>Letzte 6 Monate</Text>
        <View style={styles.chartCard}>
          <Svg width={CHART_W} height={CHART_H + 20}>
            {chartData.map((d, i) => {
              const x = i * GROUP_W + 4;
              const incH = Math.max((d.income / maxVal) * CHART_H, 2);
              const expH = Math.max((d.expense / maxVal) * CHART_H, 2);
              return (
                <React.Fragment key={d.label}>
                  <Rect
                    x={x}
                    y={CHART_H - incH}
                    width={BAR_W}
                    height={incH}
                    rx={4}
                    fill={incomeColor + "CC"}
                  />
                  <Rect
                    x={x + BAR_W + GAP}
                    y={CHART_H - expH}
                    width={BAR_W}
                    height={expH}
                    rx={4}
                    fill={expenseColor + "CC"}
                  />
                  <SvgText
                    x={x + BAR_W}
                    y={CHART_H + 14}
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
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: incomeColor }]} />
              <Text style={styles.legendText}>Einnahmen</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: expenseColor }]} />
              <Text style={styles.legendText}>Ausgaben</Text>
            </View>
          </View>
        </View>

        {/* Recent Transactions */}
        <Text style={styles.sectionTitle}>Letzte Buchungen</Text>
        <View style={styles.recentCard}>
          {recentTx.length === 0 ? (
            <Text style={styles.emptyText}>Noch keine Buchungen</Text>
          ) : (
            recentTx.map((tx) => {
              const cat = getCategoryById(tx.categoryId);
              const typeColor = tx.type === "income" ? incomeColor : expenseColor;
              return (
                <View key={tx.id} style={styles.txItem}>
                  <View style={[styles.txIconBg, { backgroundColor: (cat?.color ?? "#888") + "22" }]}>
                    <Text style={{ fontSize: 18 }}>{cat?.emoji ?? "💸"}</Text>
                  </View>
                  <View style={styles.txInfo}>
                    <Text style={styles.txNote} numberOfLines={1}>
                      {tx.note ?? cat?.name ?? "Buchung"}
                    </Text>
                    <Text style={styles.txMeta}>{formatDate(tx.date)}</Text>
                  </View>
                  <Text style={[styles.txAmount, { color: typeColor }]}>
                    {tx.type === "income" ? "+" : "-"}
                    {formatCurrency(tx.amount, data.settings.currencySymbol)}
                  </Text>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* FABs */}
      <View style={styles.fabRow}>
        <Pressable
          style={({ pressed }) => [
            styles.fab,
            styles.fabSmall,
            { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, transform: [{ scale: pressed ? 0.95 : 1 }] },
          ]}
          onPress={() => {
            if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setShowVoice(true);
          }}
        >
          <IconSymbol name="mic.fill" size={22} color={colors.primary} />
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.fab,
            { backgroundColor: colors.primary, transform: [{ scale: pressed ? 0.95 : 1 }] },
          ]}
          onPress={() => {
            if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setVoicePrefill(undefined);
            setShowAdd(true);
          }}
        >
          <IconSymbol name="plus" size={28} color="#fff" />
        </Pressable>
      </View>

      <AddTransactionSheet
        visible={showAdd}
        onClose={() => setShowAdd(false)}
        prefill={voicePrefill}
      />
      <VoiceInputSheet
        visible={showVoice}
        onClose={() => setShowVoice(false)}
        onResult={handleVoiceResult}
      />
    </ScreenContainer>
  );
}
