import React, { useState, useEffect } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { AddTransactionSheet } from "@/components/add-transaction-sheet";
import { VoiceInputSheet } from "@/components/voice-input-sheet";
import { useColors } from "@/hooks/use-colors";

export default function AddScreen() {
  const colors = useColors();
  const router = useRouter();
  const [showAdd, setShowAdd] = useState(true);
  const [showVoice, setShowVoice] = useState(false);
  const [prefill, setPrefill] = useState<{
    amount?: number;
    type?: "income" | "expense";
    categoryId?: string;
    note?: string;
  } | undefined>(undefined);

  const handleClose = () => {
    setShowAdd(false);
    router.back();
  };

  const handleVoiceResult = (result: {
    amount: number;
    type: "income" | "expense";
    categoryId: string;
    note: string;
  }) => {
    setPrefill(result);
    setShowVoice(false);
    setShowAdd(true);
  };

  return (
    <View style={{ flex: 1, backgroundColor: "transparent" }}>
      <AddTransactionSheet
        visible={showAdd}
        onClose={handleClose}
        prefill={prefill}
      />
    </View>
  );
}
