import React, { useState } from "react";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { exportTransactionsToCSV, generateCSVFileName } from "@/lib/csv-export";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  Modal,
  StyleSheet,
  Alert,
  FlatList,
  Platform,
} from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useAppData } from "@/lib/app-context";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { Category, TransactionType, AppSettings } from "@/lib/types";
import { generateId } from "@/lib/helpers";
import * as Haptics from "expo-haptics";

const EMOJI_LIST = [
  "🛒","🍽️","🚗","🏠","💊","🎮","👕","📚","🛡️","📱","💸","💼","💻","📈","🎁","💰",
  "✈️","🎵","🏋️","🐾","🌿","🍕","☕","🎬","🏖️","🚀","💡","🔧","🎓","🏥","🚌","🛵",
  "🍺","🎂","🛍️","💄","🔑","📦","🌍","⚡","🌊","🎯","🏆","🎪","🎠","🎡","🎢","🎭",
];

const CATEGORY_COLORS = [
  "#EF4444","#F97316","#F59E0B","#EAB308","#84CC16","#22C55E","#10B981","#14B8A6",
  "#06B6D4","#0EA5E9","#3B82F6","#6366F1","#8B5CF6","#A855F7","#EC4899","#64748B",
];

export default function SettingsScreen() {
  const colors = useColors();
  const { data, setCategories, setSettings } = useAppData();

  const [activeTab, setActiveTab] = useState<"categories" | "settings">("categories");
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [catName, setCatName] = useState("");
  const [catEmoji, setCatEmoji] = useState("💰");
  const [catColor, setCatColor] = useState(CATEGORY_COLORS[0]);
  const [catType, setCatType] = useState<TransactionType | "both">("expense");

  // Settings state
  const [currency, setCurrency] = useState(data.settings.currency);
  const [currencySymbol, setCurrencySymbol] = useState(data.settings.currencySymbol);
  const [monthStartDay, setMonthStartDay] = useState(data.settings.monthStartDay.toString());
  const [isExporting, setIsExporting] = useState(false);

  const openAddCategory = () => {
    setEditingCategory(null);
    setCatName("");
    setCatEmoji("💰");
    setCatColor(CATEGORY_COLORS[0]);
    setCatType("expense");
    setShowAddCategory(true);
  };

  const openEditCategory = (cat: Category) => {
    setEditingCategory(cat);
    setCatName(cat.name);
    setCatEmoji(cat.emoji);
    setCatColor(cat.color);
    setCatType(cat.type);
    setShowAddCategory(true);
  };

  const handleSaveCategory = async () => {
    if (!catName.trim()) {
      Alert.alert("Fehler", "Bitte gib einen Namen ein.");
      return;
    }
    const newCat: Category = {
      id: editingCategory?.id ?? generateId(),
      name: catName.trim(),
      emoji: catEmoji,
      color: catColor,
      type: catType,
    };
    let updated: Category[];
    if (editingCategory) {
      updated = data.categories.map((c) => (c.id === editingCategory.id ? newCat : c));
    } else {
      updated = [...data.categories, newCat];
    }
    await setCategories(updated);
    if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setShowAddCategory(false);
  };

  const handleDeleteCategory = (cat: Category) => {
    Alert.alert(
      "Kategorie löschen",
      `„${cat.name}" wirklich löschen?`,
      [
        { text: "Abbrechen", style: "cancel" },
        {
          text: "Löschen",
          style: "destructive",
          onPress: async () => {
            const updated = data.categories.filter((c) => c.id !== cat.id);
            await setCategories(updated);
          },
        },
      ]
    );
  };

  const handleSaveSettings = async () => {
    const day = parseInt(monthStartDay, 10);
    if (isNaN(day) || day < 1 || day > 28) {
      Alert.alert("Fehler", "Starttag muss zwischen 1 und 28 liegen.");
      return;
    }
    await setSettings({
      currency: currency.trim() || "EUR",
      currencySymbol: currencySymbol.trim() || "€",
      monthStartDay: day,
    });
    if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Alert.alert("Gespeichert", "Einstellungen wurden gespeichert.");
  };

  const handleExportCSV = async () => {
    try {
      setIsExporting(true);
      const csvContent = exportTransactionsToCSV(data.transactions, data.categories);
      const fileName = generateCSVFileName();

      if (Platform.OS === "web") {
        const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.setAttribute("href", url);
        link.setAttribute("download", fileName);
        link.style.visibility = "hidden";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        Alert.alert("Erfolg", "CSV wurde heruntergeladen.");
      } else {
        const fileUri = `${FileSystem.documentDirectory}${fileName}`;
        await FileSystem.writeAsStringAsync(fileUri, csvContent, { encoding: FileSystem.EncodingType.UTF8 });
        const isAvailable = await Sharing.isAvailableAsync();
        if (isAvailable) {
          await Sharing.shareAsync(fileUri, {
            mimeType: "text/csv",
            dialogTitle: "Haushaltsbuch exportieren",
            UTI: "public.comma-separated-values-text",
          });
        } else {
          Alert.alert("Fehler", "Sharing ist auf diesem Gerät nicht verfügbar.");
        }
      }
    } catch (error) {
      console.error("CSV Export Error:", error);
      Alert.alert("Fehler", "CSV-Export fehlgeschlagen.");
    } finally {
      setIsExporting(false);
    }
  };

  const expenseCategories = data.categories.filter((c) => c.type === "expense" || c.type === "both");
  const incomeCategories = data.categories.filter((c) => c.type === "income" || c.type === "both");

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
    },
    tabRow: {
      flexDirection: "row",
      marginHorizontal: 20,
      marginTop: 12,
      marginBottom: 16,
      backgroundColor: colors.background,
      borderRadius: 12,
      padding: 4,
    },
    tabBtn: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: 10,
      alignItems: "center",
    },
    tabBtnText: {
      fontSize: 14,
      fontWeight: "600",
    },
    sectionTitle: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.muted,
      textTransform: "uppercase",
      letterSpacing: 0.5,
      marginHorizontal: 20,
      marginTop: 16,
      marginBottom: 8,
    },
    catItem: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    catDot: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: "center",
      justifyContent: "center",
      marginRight: 12,
    },
    catName: {
      fontSize: 16,
      color: colors.foreground,
      flex: 1,
    },
    addBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      marginHorizontal: 20,
      marginTop: 12,
      paddingVertical: 14,
      borderRadius: 14,
      borderWidth: 1.5,
      borderStyle: "dashed",
      borderColor: colors.primary,
      gap: 8,
    },
    addBtnText: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.primary,
    },
    settingRow: {
      marginHorizontal: 20,
      marginBottom: 16,
    },
    settingLabel: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.muted,
      textTransform: "uppercase",
      letterSpacing: 0.5,
      marginBottom: 6,
    },
    settingInput: {
      backgroundColor: colors.surface,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 16,
      color: colors.foreground,
      borderWidth: 1,
      borderColor: colors.border,
    },
    saveSettingsBtn: {
      marginHorizontal: 20,
      marginTop: 8,
      borderRadius: 14,
      paddingVertical: 14,
      alignItems: "center",
      backgroundColor: colors.primary,
    },
    saveSettingsBtnText: {
      fontSize: 16,
      fontWeight: "700",
      color: "#fff",
    },
    overlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.5)",
      justifyContent: "flex-end",
    },
    modalSheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingTop: 12,
      paddingHorizontal: 20,
      paddingBottom: 32,
      maxHeight: "85%",
    },
    modalHandle: {
      width: 40,
      height: 4,
      backgroundColor: colors.border,
      borderRadius: 2,
      alignSelf: "center",
      marginBottom: 16,
    },
    modalTitle: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.foreground,
      textAlign: "center",
      marginBottom: 20,
    },
    fieldLabel: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.muted,
      textTransform: "uppercase",
      letterSpacing: 0.5,
      marginBottom: 6,
    },
    fieldInput: {
      backgroundColor: colors.background,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 16,
      color: colors.foreground,
      marginBottom: 16,
    },
    typeRow: {
      flexDirection: "row",
      gap: 8,
      marginBottom: 16,
    },
    typeBtn: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: 10,
      alignItems: "center",
      borderWidth: 1.5,
    },
    typeBtnText: {
      fontSize: 13,
      fontWeight: "600",
    },
    emojiGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginBottom: 16,
    },
    emojiBtn: {
      width: 44,
      height: 44,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    colorGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginBottom: 20,
    },
    colorBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
    },
    modalSaveBtn: {
      borderRadius: 14,
      paddingVertical: 14,
      alignItems: "center",
      backgroundColor: colors.primary,
      marginBottom: 8,
    },
    modalSaveBtnText: {
      fontSize: 16,
      fontWeight: "700",
      color: "#fff",
    },
    modalCancelBtn: {
      paddingVertical: 10,
      alignItems: "center",
    },
    modalCancelBtnText: {
      fontSize: 15,
      color: colors.muted,
    },
  });

  const renderCategoryItem = (cat: Category) => (
    <View key={cat.id} style={styles.catItem}>
      <View style={[styles.catDot, { backgroundColor: cat.color + "22" }]}>
        <Text style={{ fontSize: 20 }}>{cat.emoji}</Text>
      </View>
      <Text style={styles.catName}>{cat.name}</Text>
      <Pressable
        onPress={() => openEditCategory(cat)}
        style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, marginRight: 8 })}
      >
        <IconSymbol name="pencil" size={18} color={colors.muted} />
      </Pressable>
      <Pressable
        onPress={() => handleDeleteCategory(cat)}
        style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
      >
        <IconSymbol name="trash" size={18} color={colors.error} />
      </Pressable>
    </View>
  );

  return (
    <ScreenContainer>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Einstellungen</Text>
      </View>

      <View style={styles.tabRow}>
        <Pressable
          style={[styles.tabBtn, activeTab === "categories" && { backgroundColor: colors.primary }]}
          onPress={() => setActiveTab("categories")}
        >
          <Text style={[styles.tabBtnText, { color: activeTab === "categories" ? "#fff" : colors.muted }]}>
            Kategorien
          </Text>
        </Pressable>
        <Pressable
          style={[styles.tabBtn, activeTab === "settings" && { backgroundColor: colors.primary }]}
          onPress={() => setActiveTab("settings")}
        >
          <Text style={[styles.tabBtnText, { color: activeTab === "settings" ? "#fff" : colors.muted }]}>
            Allgemein
          </Text>
        </Pressable>
      </View>

      <ScrollView showsVerticalScrollIndicator={false}>
        {activeTab === "categories" ? (
          <>
            <Text style={styles.sectionTitle}>Ausgaben</Text>
            {expenseCategories.map(renderCategoryItem)}

            <Text style={styles.sectionTitle}>Einnahmen</Text>
            {incomeCategories.map(renderCategoryItem)}

            <Pressable style={styles.addBtn} onPress={openAddCategory}>
              <IconSymbol name="plus" size={18} color={colors.primary} />
              <Text style={styles.addBtnText}>Neue Kategorie</Text>
            </Pressable>
            <View style={{ height: 32 }} />
          </>
        ) : (
          <>
            <View style={{ height: 8 }} />
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>Währung (Code)</Text>
              <TextInput
                style={styles.settingInput}
                value={currency}
                onChangeText={setCurrency}
                placeholder="EUR"
                placeholderTextColor={colors.muted}
                returnKeyType="done"
                autoCapitalize="characters"
              />
            </View>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>Währungssymbol</Text>
              <TextInput
                style={styles.settingInput}
                value={currencySymbol}
                onChangeText={setCurrencySymbol}
                placeholder="€"
                placeholderTextColor={colors.muted}
                returnKeyType="done"
              />
            </View>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>Monat beginnt am (Tag 1–28)</Text>
              <TextInput
                style={styles.settingInput}
                value={monthStartDay}
                onChangeText={setMonthStartDay}
                placeholder="1"
                placeholderTextColor={colors.muted}
                keyboardType="number-pad"
                returnKeyType="done"
              />
            </View>
            <Pressable
              style={({ pressed }) => [styles.saveSettingsBtn, { opacity: pressed ? 0.85 : 1 }]}
              onPress={handleSaveSettings}
            >
              <Text style={styles.saveSettingsBtnText}>Speichern</Text>
            </Pressable>

            <Text style={styles.sectionTitle}>Daten exportieren</Text>
            <Pressable
              style={({ pressed }) => [
                styles.saveSettingsBtn,
                { opacity: pressed || isExporting ? 0.85 : 1 },
              ]}
              onPress={handleExportCSV}
              disabled={isExporting}
            >
              <Text style={styles.saveSettingsBtnText}>
                {isExporting ? "Wird exportiert..." : "Als CSV exportieren"}
              </Text>
            </Pressable>
            <View style={{ height: 32 }} />
          </>
        )}
      </ScrollView>

      <Modal visible={showAddCategory} transparent animationType="slide" onRequestClose={() => setShowAddCategory(false)}>
        <View style={styles.overlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>
              {editingCategory ? "Kategorie bearbeiten" : "Neue Kategorie"}
            </Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.fieldLabel}>Name</Text>
              <TextInput
                style={styles.fieldInput}
                value={catName}
                onChangeText={setCatName}
                placeholder="z. B. Lebensmittel"
                placeholderTextColor={colors.muted}
                returnKeyType="done"
              />

              <Text style={styles.fieldLabel}>Typ</Text>
              <View style={styles.typeRow}>
                {(["expense", "income", "both"] as const).map((t) => (
                  <Pressable
                    key={t}
                    style={[
                      styles.typeBtn,
                      {
                        backgroundColor: catType === t ? colors.primary : "transparent",
                        borderColor: catType === t ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => setCatType(t)}
                  >
                    <Text style={[styles.typeBtnText, { color: catType === t ? "#fff" : colors.muted }]}>
                      {t === "expense" ? "Ausgabe" : t === "income" ? "Einnahme" : "Beides"}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Emoji</Text>
              <View style={styles.emojiGrid}>
                {EMOJI_LIST.map((emoji) => (
                  <Pressable
                    key={emoji}
                    style={[
                      styles.emojiBtn,
                      {
                        backgroundColor: catEmoji === emoji ? colors.primary : colors.surface,
                        borderWidth: catEmoji === emoji ? 2 : 0,
                        borderColor: colors.primary,
                      },
                    ]}
                    onPress={() => setCatEmoji(emoji)}
                  >
                    <Text style={{ fontSize: 24 }}>{emoji}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Farbe</Text>
              <View style={styles.colorGrid}>
                {CATEGORY_COLORS.map((c) => (
                  <Pressable
                    key={c}
                    style={[
                      styles.colorBtn,
                      {
                        backgroundColor: c,
                        borderWidth: catColor === c ? 3 : 0,
                        borderColor: colors.foreground,
                      },
                    ]}
                    onPress={() => setCatColor(c)}
                  />
                ))}
              </View>

              <Pressable style={styles.modalSaveBtn} onPress={handleSaveCategory}>
                <Text style={styles.modalSaveBtnText}>Speichern</Text>
              </Pressable>
              <Pressable style={styles.modalCancelBtn} onPress={() => setShowAddCategory(false)}>
                <Text style={styles.modalCancelBtnText}>Abbrechen</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}
