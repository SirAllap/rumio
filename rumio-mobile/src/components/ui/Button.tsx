import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { colors, radius, spacing } from "@/lib/theme";

type Variant = "primary" | "secondary" | "danger" | "ghost";
type Size = "md" | "lg";

export interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: Variant;
  size?: Size;
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const FILLED: Variant[] = ["primary", "danger"];

function bg(variant: Variant): string {
  if (variant === "primary") return colors.primary;
  if (variant === "danger") return colors.danger;
  return colors.surface;
}

function fg(variant: Variant): string {
  if (FILLED.includes(variant)) return colors.white;
  return variant === "ghost" ? colors.danger : colors.primary;
}

/** The app's single button. Replaces the duplicated primary/secondary/danger/ghost button styles. */
export function Button({
  title,
  onPress,
  variant = "primary",
  size = "md",
  icon,
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
  accessibilityLabel,
}: ButtonProps) {
  const filled = FILLED.includes(variant);
  const bordered = variant === "secondary";
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: isDisabled }}
      style={[
        styles.base,
        size === "lg" && styles.lg,
        variant === "ghost" && styles.ghost,
        { backgroundColor: bg(variant) },
        bordered && styles.bordered,
        fullWidth && styles.fullWidth,
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg(variant)} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={18} color={fg(variant)} />}
          <Text style={[styles.label, { color: fg(variant) }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.md,
  },
  lg: { paddingVertical: 14 },
  ghost: { paddingVertical: 6, paddingHorizontal: spacing.md },
  bordered: { borderWidth: 1, borderColor: colors.primary },
  fullWidth: { alignSelf: "stretch" },
  disabled: { opacity: 0.6 },
  label: { fontWeight: "700", fontSize: 16 },
});
