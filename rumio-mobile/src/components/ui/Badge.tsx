import { StyleSheet, Text } from "react-native";

import { colors, radius } from "@/lib/theme";

type Tone = "primary" | "neutral" | "warning" | "danger";

export interface BadgeProps {
  label: string;
  tone?: Tone;
}

const TONES: Record<Tone, { bg: string; fg: string }> = {
  primary: { bg: colors.primarySurface, fg: colors.primary },
  neutral: { bg: colors.chipBg, fg: colors.textMuted },
  warning: { bg: "#fef3c7", fg: "#b45309" },
  danger: { bg: "#fee2e2", fg: colors.danger },
};

/** Small filled pill for labels (difficulty, tags, status). */
export function Badge({ label, tone = "primary" }: BadgeProps) {
  const c = TONES[tone];
  return (
    <Text style={[styles.badge, { backgroundColor: c.bg, color: c.fg }]}>
      {label}
    </Text>
  );
}

const styles = StyleSheet.create({
  badge: {
    fontSize: 11,
    fontWeight: "600",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    overflow: "hidden",
    alignSelf: "flex-start",
  },
});
