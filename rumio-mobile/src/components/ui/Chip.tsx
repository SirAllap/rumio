import { Pressable, StyleSheet, Text } from "react-native";

import { colors, radius, spacing } from "@/lib/theme";

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
}

/** Selectable pill. Replaces the activity / difficulty / tag / condition chips. */
export function Chip({ label, selected = false, onPress, accessibilityLabel }: ChipProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      style={[styles.chip, selected && styles.selected]}
    >
      <Text style={[styles.text, selected && styles.textSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  selected: { backgroundColor: colors.primarySurface, borderColor: colors.primary },
  text: { color: colors.textMuted, fontSize: 13 },
  textSelected: { color: colors.primary, fontWeight: "700" },
});
