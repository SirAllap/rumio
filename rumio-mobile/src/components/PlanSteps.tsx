import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, radius, spacing } from "@/lib/theme";

export interface PlanStep {
  key: string;
  title: string;
  sub: string;
  onPress: () => void;
}

/**
 * A route in a few plain steps (when to go, how to get there, with your dogs,
 * what you'll find). Each one jumps to its part of the page, so a long route
 * page reads like a checklist instead of a wall of cards.
 */
export function PlanSteps({ title, steps }: { title: string; steps: PlanStep[] }) {
  return (
    <View style={styles.box}>
      <Text style={styles.title}>{title}</Text>
      <View style={styles.card}>
        {steps.map((s, i) => (
          <Pressable
            key={s.key}
            onPress={s.onPress}
            style={({ pressed }) => [styles.step, i < steps.length - 1 && styles.divider, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`${i + 1}. ${s.title}. ${s.sub}`}
          >
            <View style={styles.n}>
              <Text style={styles.nText}>{i + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.stepTitle}>{s.title}</Text>
              <Text style={styles.stepSub} numberOfLines={2}>
                {s.sub}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.icon} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Three square shortcuts under the steps (download, directions, after the walk). */
export function QuickActions({ items }: { items: { key: string; icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; on?: boolean; busy?: boolean }[] }) {
  return (
    <View style={styles.qa}>
      {items.map((it) => (
        <Pressable
          key={it.key}
          onPress={it.onPress}
          disabled={it.busy}
          style={({ pressed }) => [styles.qaItem, it.on && styles.qaOn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={it.label}
          accessibilityState={{ selected: !!it.on, busy: !!it.busy }}
        >
          <Ionicons name={it.icon} size={22} color={it.on ? colors.onInk : colors.primary} />
          <Text style={[styles.qaText, it.on && styles.qaTextOn]} numberOfLines={2}>
            {it.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: spacing.xl },
  title: { fontSize: 13, fontWeight: "800", color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: spacing.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  step: { flexDirection: "row", alignItems: "center", gap: spacing.lg, paddingVertical: 13, paddingHorizontal: spacing.lg },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  pressed: { opacity: 0.7 },
  n: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primarySurface, alignItems: "center", justifyContent: "center" },
  nText: { color: colors.primary, fontWeight: "900", fontSize: 14 },
  stepTitle: { fontSize: 15, fontWeight: "800", color: colors.text },
  stepSub: { fontSize: 13, color: colors.textMuted, marginTop: 1, lineHeight: 18 },
  qa: { flexDirection: "row", gap: spacing.md, marginTop: spacing.md },
  qaItem: { flex: 1, alignItems: "center", gap: 6, paddingVertical: 12, paddingHorizontal: 6, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  qaOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  qaText: { fontSize: 12, fontWeight: "700", color: colors.text, textAlign: "center" },
  qaTextOn: { color: colors.onInk },
});
