// Fallback for using MaterialIcons on Android and web.

import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { SymbolWeight, SymbolViewProps } from "expo-symbols";
import { ComponentProps } from "react";
import { OpaqueColorValue, type StyleProp, type TextStyle } from "react-native";

type IconMapping = Record<SymbolViewProps["name"], ComponentProps<typeof MaterialIcons>["name"]>;
type IconSymbolName = keyof typeof MAPPING;

/**
 * SF Symbols to Material Icons mappings.
 */
const MAPPING = {
  // Navigation
  "house.fill": "home",
  "list.bullet": "list",
  "plus.circle.fill": "add-circle",
  "chart.pie.fill": "pie-chart",
  "gearshape.fill": "settings",
  // Transactions
  "arrow.up.circle.fill": "arrow-upward",
  "arrow.down.circle.fill": "arrow-downward",
  "pencil": "edit",
  "trash": "delete",
  "checkmark.circle.fill": "check-circle",
  "xmark.circle.fill": "cancel",
  // Voice
  "mic.fill": "mic",
  "mic.slash.fill": "mic-off",
  "waveform": "graphic-eq",
  // Categories
  "tag.fill": "label",
  "folder.fill": "folder",
  // Navigation helpers
  "chevron.left": "chevron-left",
  "chevron.right": "chevron-right",
  "chevron.left.forwardslash.chevron.right": "code",
  "chevron.down": "expand-more",
  "chevron.up": "expand-less",
  // Misc
  "paperplane.fill": "send",
  "calendar": "calendar-today",
  "repeat": "repeat",
  "info.circle": "info",
  "square.and.arrow.up": "share",
  "arrow.clockwise": "refresh",
  "magnifyingglass": "search",
  "xmark": "close",
  "plus": "add",
  "minus": "remove",
  "ellipsis": "more-horiz",
  "star.fill": "star",
  "bell.fill": "notifications",
  "creditcard.fill": "credit-card",
  "banknote": "payments",
  "chart.bar.fill": "bar-chart",
  "chart.line.uptrend.xyaxis": "trending-up",
  "eurosign.circle.fill": "euro",
  "lock.fill": "lock",
  "person.fill": "person",
  "photo": "photo",
  "doc.text": "description",
  "arrow.left": "arrow-back",
} as IconMapping;

/**
 * An icon component that uses native SF Symbols on iOS, and Material Icons on Android and web.
 */
export function IconSymbol({
  name,
  size = 24,
  color,
  style,
}: {
  name: IconSymbolName;
  size?: number;
  color: string | OpaqueColorValue;
  style?: StyleProp<TextStyle>;
  weight?: SymbolWeight;
}) {
  return <MaterialIcons color={color} size={size} name={MAPPING[name]} style={style} />;
}
