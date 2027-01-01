import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, getBrandText, spacing } from "@/lib/theme";

type Icon = keyof typeof Ionicons.glyphMap;

/** A line of a page: an icon, what it is and, if it does something, a tap. */
export function InfoRow({
  icon,
  title,
  sub,
  go,
  tone,
  disabled,
  onPress,
}: {
  icon: Icon;
  title: string;
  sub?: string;
  /** The icon on the right: where the tap takes you. */
  go?: Icon;
  tone?: "warn";
  disabled?: boolean;
  onPress?: () => void;
}) {
  const color = tone === "warn" ? colors.diffHard : getBrandText();
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
      onPress={onPress}
      disabled={!onPress || disabled}
      accessibilityRole={onPress ? "button" : undefined}
    >
      <Ionicons name={icon} size={22} color={color} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, tone === "warn" && { color }]}>{title}</Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
      {onPress && go ? <Ionicons name={go} size={19} color={colors.textMuted} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.lg, minHeight: 56, paddingVertical: 6 },
  title: { fontSize: 16, lineHeight: 21, fontWeight: "600", color: colors.text },
  sub: { fontSize: 14, lineHeight: 19, color: colors.textMuted, marginTop: 1 },
});
