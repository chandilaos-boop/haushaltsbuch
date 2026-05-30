import React, { useState, useMemo, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  Alert,
  Platform,
  TextInput,
} from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useAppData } from "@/lib/app-context";
import { Transaction } from "@/lib/types";
import {
  formatCurrency,
  formatDate,
  filterTransactionsByMonth,
  sumByType,
} from "@/lib/helpers";
import { searchTransactions } from "@/lib/search";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { AddTransactionSheet } from "@/components/add-transaction-sheet";
import { themeColors } from "@/theme.config";
import * as Haptics from "expo-haptics";

export default function TransactionsScreen() {
  const colors = useColors();
  const { data, deleteTransaction } = useAppData();

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [filterType, setFilterType] = useState<"all" | "income" | "expense">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [editTx, setEditTx] = useState<Transaction | undefined>(undefined);
  const [showEdit, setShowEdit] = useState(false);

  const scheme = colors.background === '#F9FAFB' ? 'light' : 'dark';
  const incomeColor = themeColors.income[scheme];
  const expenseColor = themeColors.expense[scheme];

  const monthTransactions = useMemo(
    () => filterTransactionsByMonth(data.transactions, year, month),
    [data.transactions, year, month]
  );

  const filtered = useMemo(() => {
    let result = monthTransactions;
    if (filterType !== "all") {
      result = result.filter((t) => t.type === filterType);
    }
    if (searchQuery.trim()) {
      result = searchTransactions(result, data.categories, searchQuery);
    }
    return result;
  }, [monthTransactions, filterType, searchQuery, data.categories]);

  const { income, expense } = useMemo(() => sumByType(monthTransactions), [monthTransactions]);

  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("de-DE", {
    month: "long",
    year: "numeric",
  });

  const prevMonth = () => {
    if (month === 1) { setMonth(12); setYear(y => y - 1); }
    else setMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (month === 12) { setMonth(1); setYear(y => y + 1); }
    else setMonth(m => m + 1);
  };

  const handleDelete = useCallback((tx: Transaction) => {
    Alert.alert(
      "Buchung löschen",
      `„${tx.note ?? formatCurrency(tx.amount, data.settings.currencySymbol)}" wirklich löschen?`,
      [
        { text: "Abbrechen", style: "cancel" },
        {
          text: "Löschen",
          style: "destructive",
          onPress: async () => {
            await deleteTransaction(tx.id);
            if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          },
        },
      ]
    );
  }, [deleteTransaction, data.settings.currencySymbol]);

  const getCategoryById = (id: string) => data.categories.find((c) => c.id === id);

  const styles = StyleSheet.create({
    header: {
      paddingHorizontal: 20,
      paddingTop: 16,
      paddingBottom: 8,
    },
    headerTitle: {
      fontSize: 28,
      fontWeight: "700",
      color: colors.foreground,
      marginBottom: 12,
    },
    monthRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    monthLabel: {
      fontSize: 17,
      fontWeight: "600",
      color: colors.foreground,
    },
    monthBtn: {
      padding: 8,
    },
    summaryRow: {
      flexDirection: "row",
      gap: 10,
      marginBottom: 12,
    },
    summaryCard: {
      flex: 1,
      borderRadius: 12,
      padding: 12,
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
    searchContainer: {
      flexDirection: "row",
      alignItems: "center",
      marginHorizontal: 20,
      marginBottom: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 8,
    },
    searchInput: {
      flex: 1,
      fontSize: 16,
      color: colors.foreground,
      paddingVertical: 8,
    },
    clearBtn: {
      padding: 4,
    },
    filterRow: {
      flexDirection: "row",
      gap: 8,
      marginBottom: 4,
    },
    filterBtn: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 20,
      borderWidth: 1.5,
    },
    filterBtnText: {
      fontSize: 13,
      fontWeight: "600",
    },
    txItem: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 20,
      paddingVertical: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    txIconBg: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: "center",
      justifyContent: "center",
      marginRight: 12,
    },
    txEmoji: {
      fontSize: 20,
    },
    txInfo: {
      flex: 1,
    },
    txNote: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.foreground,
    },
    txMeta: {
      fontSize: 12,
      color: colors.muted,
      marginTop: 2,
    },
    txAmount: {
      fontSize: 16,
      fontWeight: "700",
      marginRight: 8,
    },
    emptyContainer: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 60,
    },
    emptyText: {
      fontSize: 16,
      color: colors.muted,
      textAlign: "center",
    },
  });

  const renderItem = ({ item }: { item: Transaction }) => {
    const cat = getCategoryById(item.categoryId);
    const typeColor = item.type === "income" ? incomeColor : expenseColor;
    return (
      <Pressable
        style={({ pressed }) => [styles.txItem, { backgroundColor: pressed ? colors.background : "transparent" }]}
        onPress={() => { setEditTx(item); setShowEdit(true); }}
        onLongPress={() => handleDelete(item)}
      >
        <View style={[styles.txIconBg, { backgroundColor: (cat?.color ?? "#888") + "22" }]}>
          <Text style={styles.txEmoji}>{cat?.emoji ?? "💸"}</Text>
        </View>
        <View style={styles.txInfo}>
          <Text style={styles.txNote} numberOfLines={1}>
            {item.note ?? cat?.name ?? "Buchung"}
          </Text>
          <Text style={styles.txMeta}>
            {cat?.name} · {formatDate(item.date)}
            {item.recurrence.interval !== "none" && " 🔁"}
          </Text>
        </View>
        <Text style={[styles.txAmount, { color: typeColor }]}>
          {item.type === "income" ? "+" : "-"}
          {formatCurrency(item.amount, data.settings.currencySymbol)}
        </Text>
        <Pressable
          onPress={() => handleDelete(item)}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          <IconSymbol name="trash" size={16} color={colors.muted} />
        </Pressable>
      </Pressable>
    );
  };

  return (
    <ScreenContainer>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Buchungen</Text>

        {/* Month Selector */}
        <View style={styles.monthRow}>
          <Pressable style={styles.monthBtn} onPress={prevMonth}>
            <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
          </Pressable>
          <Text style={styles.monthLabel}>{monthLabel}</Text>
          <Pressable style={styles.monthBtn} onPress={nextMonth}>
            <IconSymbol name="chevron.right" size={20} color={colors.foreground} />
          </Pressable>
        </View>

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
        </View>

        {/* Search */}
        <View style={styles.searchContainer}>
          <IconSymbol name="magnifyingglass" size={18} color={colors.muted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Suchen..."
            placeholderTextColor={colors.muted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="done"
          />
          {searchQuery.length > 0 && (
            <Pressable
              style={styles.clearBtn}
              onPress={() => setSearchQuery("")}
            >
              <IconSymbol name="xmark.circle.fill" size={18} color={colors.muted} />
            </Pressable>
          )}
        </View>

        {/* Filter */}
        <View style={styles.filterRow}>
          {(["all", "income", "expense"] as const).map((f) => (
            <Pressable
              key={f}
              style={[
                styles.filterBtn,
                {
                  backgroundColor: filterType === f ? colors.primary : "transparent",
                  borderColor: filterType === f ? colors.primary : colors.border,
                },
              ]}
              onPress={() => setFilterType(f)}
            >
              <Text style={[styles.filterBtnText, { color: filterType === f ? "#fff" : colors.muted }]}>
                {f === "all" ? "Alle" : f === "income" ? "Einnahmen" : "Ausgaben"}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>
              {searchQuery ? "Keine Treffer gefunden" : "Keine Buchungen\nfür diesen Monat"}
            </Text>
          </View>
        }
        showsVerticalScrollIndicator={false}
      />

      <AddTransactionSheet
        visible={showEdit}
        onClose={() => setShowEdit(false)}
        editTransaction={editTx}
      />
    </ScreenContainer>
  );
}
