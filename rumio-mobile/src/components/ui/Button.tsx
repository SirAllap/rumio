import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { colors, getBrandText, radius, spacing } from "@/lib/theme";

type Variant = "primary" | "secondary" | "danger" | "ghost" | "ink";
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

const FILLED: Variant[] = ["primary", "danger", "ink"];

function bg(variant: Variant): string {
  if (variant === "primary") return colors.primary;
  if (variant === "danger") return colors.danger;
  if (variant === "ink") return colors.ink;
  if (variant === "secondary") return colors.primarySurface;
  return "transparent";
}

function fg(variant: Variant): string {
  if (variant === "ink") return colors.onInk;
  if (FILLED.includes(variant)) return colors.white;
  return variant === "ghost" ? colors.danger : getBrandText();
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
    paddingVertical: 13,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.md + 2,
    minHeight: 48,
  },
  lg: { paddingVertical: 16, borderRadius: radius.lg },
  ghost: { paddingVertical: 6, paddingHorizontal: spacing.md },
  bordered: {},
  fullWidth: { alignSelf: "stretch" },
  disabled: { opacity: 0.6 },
  label: { fontWeight: "800", fontSize: 16, letterSpacing: 0.1 },
});
