import React, { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { AddTransactionSheet } from "@/components/add-transaction-sheet";

export default function AddScreen() {
  const router = useRouter();
  const [showAdd, setShowAdd] = useState(true);

  const handleClose = () => {
    setShowAdd(false);
    router.back();
  };

  return (
    <View style={{ flex: 1, backgroundColor: "transparent" }}>
      <AddTransactionSheet visible={showAdd} onClose={handleClose} />
    </View>
  );
}
