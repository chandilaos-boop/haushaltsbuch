import React, { useState, useCallback, useRef, useEffect } from "react";
import {
  View,
  Text,
  Pressable,
  Modal,
  StyleSheet,
  Platform,
  Alert,
  ActivityIndicator,
  Animated,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import {
  useAudioRecorder,
  useAudioRecorderState,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  RecordingPresets,
} from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import { useColors } from "@/hooks/use-colors";
import { useAppData } from "@/lib/app-context";
import { trpc } from "@/lib/trpc";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { themeColors } from "@/theme.config";

interface ParsedResult {
  transcribedText: string;
  amount: number;
  type: "income" | "expense";
  categoryId: string;
  note: string;
}

interface Props {
  visible: boolean;
  onClose: () => void;
  onResult: (result: ParsedResult) => void;
}

export function VoiceInputSheet({ visible, onClose, onResult }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { data } = useAppData();

  const [phase, setPhase] = useState<"idle" | "recording" | "processing" | "result">("idle");
  const [transcribedText, setTranscribedText] = useState("");
  const [parsedResult, setParsedResult] = useState<ParsedResult | null>(null);
  const [permissionGranted, setPermissionGranted] = useState(false);

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pulseLoop = useRef<Animated.CompositeAnimation | null>(null);

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder);

  const transcribeMutation = trpc.voice.transcribeAndParse.useMutation();

  const scheme = colors.background === '#F9FAFB' ? 'light' : 'dark';
  const incomeColor = themeColors.income[scheme];
  const expenseColor = themeColors.expense[scheme];

  // Request permissions on mount
  useEffect(() => {
    (async () => {
      const { granted } = await requestRecordingPermissionsAsync();
      setPermissionGranted(granted);
      if (granted) {
        await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      }
    })();
  }, []);

  // Reset state when sheet opens
  useEffect(() => {
    if (visible) {
      setPhase("idle");
      setTranscribedText("");
      setParsedResult(null);
    }
  }, [visible]);

  // Pulse animation for recording
  useEffect(() => {
    if (phase === "recording") {
      pulseLoop.current = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.2, duration: 600, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
        ])
      );
      pulseLoop.current.start();
    } else {
      pulseLoop.current?.stop();
      pulseAnim.setValue(1);
    }
    return () => {
      pulseLoop.current?.stop();
    };
  }, [phase]);

  const startRecording = useCallback(async () => {
    if (!permissionGranted) {
      Alert.alert(
        "Mikrofon-Zugriff",
        "Bitte erlaube den Zugriff auf das Mikrofon in den Einstellungen."
      );
      return;
    }
    try {
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setPhase("recording");
      if (Platform.OS !== "web") {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      }
    } catch (e) {
      Alert.alert("Fehler", "Aufnahme konnte nicht gestartet werden.");
    }
  }, [permissionGranted, audioRecorder]);

  const stopRecording = useCallback(async () => {
    try {
      await audioRecorder.stop();
      setPhase("processing");
      if (Platform.OS !== "web") {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }

      const uri = audioRecorder.uri;
      if (!uri) {
        throw new Error("Keine Aufnahme gefunden.");
      }

      // Read file as base64
      const base64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      // Determine mime type
      const mimeType = Platform.OS === "ios" ? "audio/m4a" : "audio/webm";

      // Send to server
      const categories = data.categories.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
      }));

      const result = await transcribeMutation.mutateAsync({
        audioBase64: base64,
        mimeType,
        categories,
      });

      setTranscribedText(result.transcribedText);
      setParsedResult(result);
      setPhase("result");

      if (Platform.OS !== "web") {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } catch (e: any) {
      Alert.alert("Fehler", e?.message ?? "Verarbeitung fehlgeschlagen.");
      setPhase("idle");
    }
  }, [audioRecorder, data.categories, transcribeMutation]);

  const handleConfirm = useCallback(() => {
    if (parsedResult) {
      onResult(parsedResult);
      onClose();
    }
  }, [parsedResult, onResult, onClose]);

  const styles = StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.5)",
      justifyContent: "flex-end",
    },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      paddingTop: 12,
      paddingHorizontal: 24,
      paddingBottom: Math.max(insets.bottom, 32),
      alignItems: "center",
      minHeight: 320,
    },
    handle: {
      width: 40,
      height: 4,
      backgroundColor: colors.border,
      borderRadius: 2,
      marginBottom: 24,
    },
    title: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.foreground,
      marginBottom: 8,
    },
    subtitle: {
      fontSize: 14,
      color: colors.muted,
      textAlign: "center",
      marginBottom: 32,
    },
    micBtn: {
      width: 88,
      height: 88,
      borderRadius: 44,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 24,
    },
    transcribedText: {
      fontSize: 15,
      color: colors.muted,
      textAlign: "center",
      fontStyle: "italic",
      marginBottom: 20,
      paddingHorizontal: 8,
    },
    resultCard: {
      width: "100%",
      backgroundColor: colors.background,
      borderRadius: 16,
      padding: 16,
      marginBottom: 20,
    },
    resultAmount: {
      fontSize: 32,
      fontWeight: "700",
      textAlign: "center",
      marginBottom: 8,
    },
    resultNote: {
      fontSize: 15,
      color: colors.muted,
      textAlign: "center",
    },
    resultCategory: {
      fontSize: 13,
      color: colors.muted,
      textAlign: "center",
      marginTop: 4,
    },
    confirmBtn: {
      width: "100%",
      borderRadius: 14,
      paddingVertical: 16,
      alignItems: "center",
      marginBottom: 8,
    },
    confirmBtnText: {
      fontSize: 17,
      fontWeight: "700",
      color: "#fff",
    },
    cancelBtn: {
      paddingVertical: 12,
      alignItems: "center",
    },
    cancelBtnText: {
      fontSize: 15,
      color: colors.muted,
    },
  });

  const getCategoryById = (id: string) => data.categories.find((c) => c.id === id);

  const renderContent = () => {
    if (phase === "idle") {
      return (
        <>
          <Text style={styles.title}>Spracheingabe</Text>
          <Text style={styles.subtitle}>
            Tippe auf das Mikrofon und sprich{"\n"}z. B. „Supermarkt 45 Euro"
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.micBtn,
              {
                backgroundColor: colors.primary,
                transform: [{ scale: pressed ? 0.95 : 1 }],
              },
            ]}
            onPress={startRecording}
          >
            <IconSymbol name="mic.fill" size={40} color="#fff" />
          </Pressable>
          <Pressable style={styles.cancelBtn} onPress={onClose}>
            <Text style={styles.cancelBtnText}>Abbrechen</Text>
          </Pressable>
        </>
      );
    }

    if (phase === "recording") {
      return (
        <>
          <Text style={styles.title}>Aufnahme läuft...</Text>
          <Text style={styles.subtitle}>Tippe erneut um zu stoppen</Text>
          <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
            <Pressable
              style={[styles.micBtn, { backgroundColor: expenseColor }]}
              onPress={stopRecording}
            >
              <IconSymbol name="waveform" size={40} color="#fff" />
            </Pressable>
          </Animated.View>
          <Pressable style={styles.cancelBtn} onPress={() => { audioRecorder.stop(); setPhase("idle"); }}>
            <Text style={styles.cancelBtnText}>Abbrechen</Text>
          </Pressable>
        </>
      );
    }

    if (phase === "processing") {
      return (
        <>
          <Text style={styles.title}>Verarbeitung...</Text>
          <Text style={styles.subtitle}>Sprache wird analysiert</Text>
          <ActivityIndicator size="large" color={colors.primary} style={{ marginVertical: 24 }} />
        </>
      );
    }

    if (phase === "result" && parsedResult) {
      const cat = getCategoryById(parsedResult.categoryId);
      const typeColor = parsedResult.type === "income" ? incomeColor : expenseColor;
      return (
        <>
          <Text style={styles.title}>Erkannt</Text>
          <Text style={styles.transcribedText}>„{transcribedText}"</Text>
          <View style={styles.resultCard}>
            <Text style={[styles.resultAmount, { color: typeColor }]}>
              {parsedResult.type === "income" ? "+" : "-"}
              {parsedResult.amount.toFixed(2).replace(".", ",")} €
            </Text>
            <Text style={styles.resultNote}>{parsedResult.note}</Text>
            {cat && (
              <Text style={styles.resultCategory}>
                {cat.emoji} {cat.name}
              </Text>
            )}
          </View>
          <Pressable
            style={({ pressed }) => [
              styles.confirmBtn,
              { backgroundColor: typeColor, opacity: pressed ? 0.85 : 1 },
            ]}
            onPress={handleConfirm}
          >
            <Text style={styles.confirmBtnText}>Übernehmen</Text>
          </Pressable>
          <Pressable style={styles.cancelBtn} onPress={() => setPhase("idle")}>
            <Text style={styles.cancelBtnText}>Neu aufnehmen</Text>
          </Pressable>
        </>
      );
    }

    return null;
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          {renderContent()}
        </View>
      </View>
    </Modal>
  );
}
