import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { colors, spacing } from "@/lib/theme";
import { tx } from "@/lib/i18n";

/**
 * Shown in place of a MapView when interactive maps are unavailable (no Google
 * Maps API key in a standalone build). Keeps the screen functional instead of
 * crashing.
 */
export function MapUnavailable({
  style,
  message = tx("Map unavailable in this build.", "Mapa no disponible en esta versión."),
}: {
  style?: StyleProp<ViewStyle>;
  message?: string;
}) {
  return (
    <View style={[styles.box, style]}>
      <Ionicons name="map-outline" size={32} color={colors.icon} />
      <Text style={styles.text}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.thumb,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    padding: spacing.xl,
  },
  text: { color: colors.textMuted, fontSize: 13, textAlign: "center" },
});
