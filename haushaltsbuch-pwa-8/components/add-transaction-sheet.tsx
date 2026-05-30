import React, { useState, useCallback, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  Modal,
  ScrollView,
  StyleSheet,
  Platform,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { useColors } from "@/hooks/use-colors";
import { themeColors } from "@/theme.config";
import { useAppData } from "@/lib/app-context";
import { Transaction, TransactionType, RecurrenceInterval, Category } from "@/lib/types";
import { todayISO, generateId, recurrenceLabel, formatDate } from "@/lib/helpers";
import { IconSymbol } from "@/components/ui/icon-symbol";

interface Props {
  visible: boolean;
  onClose: () => void;
  editTransaction?: Transaction;
  prefill?: {
    amount?: number;
    type?: TransactionType;
    categoryId?: string;
    note?: string;
  };
}

const RECURRENCE_OPTIONS: RecurrenceInterval[] = ["none", "daily", "weekly", "monthly", "quarterly", "yearly"];

export function AddTransactionSheet({ visible, onClose, editTransaction, prefill }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { data, addTransaction, updateTransaction } = useAppData();

  const [amount, setAmount] = useState("");
  const [type, setType] = useState<TransactionType>("expense");
  const [categoryId, setCategoryId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [recurrence, setRecurrence] = useState<RecurrenceInterval>("none");
  const [recurrenceEndDate, setRecurrenceEndDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);

  const filteredCategories = data.categories.filter(
    (c) => c.type === type || c.type === "both"
  );

  useEffect(() => {
    if (visible) {
      if (editTransaction) {
        setAmount(editTransaction.amount.toString());
        setType(editTransaction.type);
        setCategoryId(editTransaction.categoryId);
        setDate(editTransaction.date);
        setNote(editTransaction.note ?? "");
        setRecurrence(editTransaction.recurrence.interval);
        setRecurrenceEndDate(editTransaction.recurrence.endDate ?? "");
      } else if (prefill) {
        setAmount(prefill.amount ? prefill.amount.toString() : "");
        setType(prefill.type ?? "expense");
        setCategoryId(prefill.categoryId ?? "");
        setNote(prefill.note ?? "");
        setDate(todayISO());
        setRecurrence("none");
        setRecurrenceEndDate("");
      } else {
        setAmount("");
        setType("expense");
        setCategoryId("");
        setDate(todayISO());
        setNote("");
        setRecurrence("none");
        setRecurrenceEndDate("");
      }
    }
  }, [visible, editTransaction, prefill]);

  // Auto-select first category when type changes
  useEffect(() => {
    const cats = data.categories.filter((c) => c.type === type || c.type === "both");
    if (cats.length > 0 && !cats.find((c) => c.id === categoryId)) {
      setCategoryId(cats[0].id);
    }
  }, [type, data.categories]);

  const selectedCategory = data.categories.find((c) => c.id === categoryId);

  const handleSave = useCallback(async () => {
    const numAmount = parseFloat(amount.replace(",", "."));
    if (!numAmount || numAmount <= 0) {
      Alert.alert("Fehler", "Bitte gib einen gültigen Betrag ein.");
      return;
    }
    if (!categoryId) {
      Alert.alert("Fehler", "Bitte wähle eine Kategorie.");
      return;
    }

    setSaving(true);
    try {
      const tx: Omit<Transaction, "id" | "createdAt"> = {
        amount: numAmount,
        type,
        categoryId,
        date,
        note: note.trim() || undefined,
        recurrence: {
          interval: recurrence,
          endDate: recurrenceEndDate || undefined,
        },
      };

      if (editTransaction) {
        await updateTransaction({ ...tx, id: editTransaction.id, createdAt: editTransaction.createdAt });
      } else {
        await addTransaction(tx);
      }

      if (Platform.OS !== "web") {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  }, [amount, type, categoryId, date, note, recurrence, recurrenceEndDate, editTransaction, addTransaction, updateTransaction, onClose]);

  const styles = StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.5)",
      justifyContent: "flex-end",
    },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingTop: 12,
      paddingHorizontal: 20,
      paddingBottom: Math.max(insets.bottom, 20),
      maxHeight: "90%",
    },
    handle: {
      width: 40,
      height: 4,
      backgroundColor: colors.border,
      borderRadius: 2,
      alignSelf: "center",
      marginBottom: 16,
    },
    title: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.foreground,
      marginBottom: 20,
      textAlign: "center",
    },
    typeRow: {
      flexDirection: "row",
      backgroundColor: colors.background,
      borderRadius: 12,
      padding: 4,
      marginBottom: 20,
    },
    typeBtn: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: 10,
      alignItems: "center",
    },
    typeBtnText: {
      fontSize: 15,
      fontWeight: "600",
    },
    label: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.muted,
      marginBottom: 6,
      textTransform: "uppercase",
      letterSpacing: 0.5,
    },
    amountInput: {
      fontSize: 36,
      fontWeight: "700",
      color: colors.foreground,
      textAlign: "center",
      backgroundColor: colors.background,
      borderRadius: 14,
      paddingVertical: 16,
      paddingHorizontal: 20,
      marginBottom: 16,
    },
    row: {
      flexDirection: "row",
      gap: 12,
      marginBottom: 16,
    },
    halfField: {
      flex: 1,
    },
    fieldBox: {
      backgroundColor: colors.background,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      marginBottom: 16,
    },
    fieldText: {
      fontSize: 15,
      color: colors.foreground,
    },
    categoryRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    noteInput: {
      backgroundColor: colors.background,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 15,
      color: colors.foreground,
      marginBottom: 16,
    },
    recurrenceScroll: {
      marginBottom: 16,
    },
    recurrenceBtn: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 20,
      borderWidth: 1.5,
      marginRight: 8,
    },
    recurrenceBtnText: {
      fontSize: 13,
      fontWeight: "600",
    },
    saveBtn: {
      borderRadius: 14,
      paddingVertical: 16,
      alignItems: "center",
      marginTop: 4,
    },
    saveBtnText: {
      fontSize: 17,
      fontWeight: "700",
      color: "#fff",
    },
    cancelBtn: {
      paddingVertical: 12,
      alignItems: "center",
      marginTop: 8,
    },
    cancelBtnText: {
      fontSize: 15,
      color: colors.muted,
    },
    // Category picker modal
    pickerOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.5)",
      justifyContent: "flex-end",
    },
    pickerSheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingTop: 12,
      paddingHorizontal: 16,
      paddingBottom: Math.max(insets.bottom, 20),
      maxHeight: "70%",
    },
    pickerTitle: {
      fontSize: 17,
      fontWeight: "700",
      color: colors.foreground,
      textAlign: "center",
      marginBottom: 16,
    },
    catItem: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 12,
      paddingHorizontal: 8,
      borderRadius: 10,
      marginBottom: 4,
    },
    catEmoji: {
      fontSize: 24,
      marginRight: 12,
    },
    catName: {
      fontSize: 16,
      color: colors.foreground,
      flex: 1,
    },
  });

  const scheme = colors.background === '#F9FAFB' ? 'light' : 'dark';
  const incomeColor = themeColors.income[scheme];
  const expenseColor = themeColors.expense[scheme];
  const activeTypeColor = type === "income" ? incomeColor : expenseColor;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.title}>
            {editTransaction ? "Buchung bearbeiten" : "Neue Buchung"}
          </Text>

          {/* Type Toggle */}
          <View style={styles.typeRow}>
            <Pressable
              style={[styles.typeBtn, type === "expense" && { backgroundColor: expenseColor }]}
              onPress={() => setType("expense")}
            >
              <Text style={[styles.typeBtnText, { color: type === "expense" ? "#fff" : colors.muted }]}>
                Ausgabe
              </Text>
            </Pressable>
            <Pressable
              style={[styles.typeBtn, type === "income" && { backgroundColor: incomeColor }]}
              onPress={() => setType("income")}
            >
              <Text style={[styles.typeBtnText, { color: type === "income" ? "#fff" : colors.muted }]}>
                Einnahme
              </Text>
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Amount */}
            <TextInput
              style={styles.amountInput}
              value={amount}
              onChangeText={setAmount}
              placeholder={`0,00 ${data.settings.currencySymbol}`}
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              returnKeyType="done"
            />

            {/* Category */}
            <Text style={styles.label}>Kategorie</Text>
            <Pressable style={styles.fieldBox} onPress={() => setShowCategoryPicker(true)}>
              <View style={styles.categoryRow}>
                <Text style={{ fontSize: 22 }}>{selectedCategory?.emoji ?? "📂"}</Text>
                <Text style={[styles.fieldText, { flex: 1 }]}>
                  {selectedCategory?.name ?? "Kategorie wählen"}
                </Text>
                <IconSymbol name="chevron.right" size={16} color={colors.muted} />
              </View>
            </Pressable>

            {/* Date */}
            <Text style={styles.label}>Datum</Text>
            <View style={styles.fieldBox}>
              <TextInput
                style={styles.fieldText}
                value={date}
                onChangeText={setDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.muted}
                returnKeyType="done"
              />
            </View>

            {/* Note */}
            <Text style={styles.label}>Notiz (optional)</Text>
            <TextInput
              style={styles.noteInput}
              value={note}
              onChangeText={setNote}
              placeholder="Beschreibung..."
              placeholderTextColor={colors.muted}
              returnKeyType="done"
            />

            {/* Recurrence */}
            <Text style={styles.label}>Wiederholung</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.recurrenceScroll}
            >
              {RECURRENCE_OPTIONS.map((opt) => (
                <Pressable
                  key={opt}
                  style={[
                    styles.recurrenceBtn,
                    {
                      backgroundColor: recurrence === opt ? activeTypeColor : "transparent",
                      borderColor: recurrence === opt ? activeTypeColor : colors.border,
                    },
                  ]}
                  onPress={() => setRecurrence(opt)}
                >
                  <Text
                    style={[
                      styles.recurrenceBtnText,
                      { color: recurrence === opt ? "#fff" : colors.muted },
                    ]}
                  >
                    {recurrenceLabel(opt)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            {recurrence !== "none" && (
              <>
                <Text style={styles.label}>Enddatum (optional)</Text>
                <View style={styles.fieldBox}>
                  <TextInput
                    style={styles.fieldText}
                    value={recurrenceEndDate}
                    onChangeText={setRecurrenceEndDate}
                    placeholder="YYYY-MM-DD (leer = kein Ende)"
                    placeholderTextColor={colors.muted}
                    returnKeyType="done"
                  />
                </View>
              </>
            )}

            {/* Save */}
            <Pressable
              style={({ pressed }) => [
                styles.saveBtn,
                { backgroundColor: activeTypeColor, opacity: pressed ? 0.85 : 1 },
              ]}
              onPress={handleSave}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveBtnText}>
                  {editTransaction ? "Speichern" : "Hinzufügen"}
                </Text>
              )}
            </Pressable>

            <Pressable style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelBtnText}>Abbrechen</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>

      {/* Category Picker */}
      <Modal
        visible={showCategoryPicker}
        transparent
        animationType="slide"
        onRequestClose={() => setShowCategoryPicker(false)}
      >
        <View style={styles.pickerOverlay}>
          <View style={styles.pickerSheet}>
            <Text style={styles.pickerTitle}>Kategorie wählen</Text>
            <ScrollView>
              {filteredCategories.map((cat) => (
                <Pressable
                  key={cat.id}
                  style={({ pressed }) => [
                    styles.catItem,
                    {
                      backgroundColor:
                        cat.id === categoryId
                          ? cat.color + "22"
                          : pressed
                          ? colors.background
                          : "transparent",
                    },
                  ]}
                  onPress={() => {
                    setCategoryId(cat.id);
                    setShowCategoryPicker(false);
                  }}
                >
                  <Text style={styles.catEmoji}>{cat.emoji}</Text>
                  <Text style={styles.catName}>{cat.name}</Text>
                  {cat.id === categoryId && (
                    <IconSymbol name="checkmark.circle.fill" size={20} color={activeTypeColor} />
                  )}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Modal>
  );
}
