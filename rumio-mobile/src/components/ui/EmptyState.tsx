import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";

import { colors, spacing } from "@/lib/theme";

import { Button } from "./Button";

export interface EmptyStateProps {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  action?: { label: string; onPress: () => void };
}

/** Centered icon + message (+ optional CTA). Replaces login-gates and "no X yet" blocks. */
export function EmptyState({ icon, title, subtitle, action }: EmptyStateProps) {
  return (
    <View style={styles.wrap}>
      {icon && <Ionicons name={icon} size={40} color={colors.icon} />}
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {action && (
        <Button title={action.label} onPress={action.onPress} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.lg,
    padding: spacing.xxl,
  },
  title: { fontSize: 16, color: colors.textMuted, textAlign: "center" },
  subtitle: { fontSize: 14, color: colors.textFaint, textAlign: "center" },
});
