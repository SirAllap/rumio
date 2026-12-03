import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, radius, spacing, typography } from "@/lib/theme";
import { ACTIVITY_GROUPS, ACTIVITY_ICONS, ACTIVITY_LABELS } from "@/lib/types";
import { tx } from "@/lib/i18n";

/**
 * Categorised grid of activity types, modelled on Wikiloc's "Select an activity"
 * screen. Renders the shared ACTIVITY_GROUPS plus an optional "Recent" section,
 * and flex-wraps tiles so adding a sixth activity later needs no layout change.
 */
export function ActivityPicker({
  value,
  onSelect,
  recent,
}: {
  value: string;
  onSelect: (key: string) => void;
  recent?: string;
}) {
  const sections = [
    ...(recent ? [{ title: tx("Recent", "Recientes"), keys: [recent] }] : []),
    ...ACTIVITY_GROUPS,
  ];

  return (
    <View style={styles.wrap}>
      {sections.map((section) => (
        <View key={section.title} style={styles.section}>
          <Text style={styles.sectionTitle}>{section.title.toUpperCase()}</Text>
          <View style={styles.grid}>
            {section.keys.map((key) => {
              const selected = key === value;
              return (
                <Pressable
                  key={`${section.title}-${key}`}
                  style={[styles.tile, selected && styles.tileActive]}
                  onPress={() => onSelect(key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={ACTIVITY_LABELS[key]}
                >
                  <Ionicons
                    name={ACTIVITY_ICONS[key]}
                    size={30}
                    color={selected ? colors.primary : colors.text}
                  />
                  <Text
                    style={[styles.tileLabel, selected && styles.tileLabelActive]}
                    numberOfLines={1}
                  >
                    {ACTIVITY_LABELS[key]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xl },
  section: { gap: spacing.md },
  sectionTitle: {
    ...typography.captionSm,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg },
  tile: {
    flexGrow: 1,
    flexBasis: "28%",
    minWidth: 96,
    aspectRatio: 1.1,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
  tileActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySurface,
  },
  tileLabel: { ...typography.caption, color: colors.text, textAlign: "center" },
  tileLabelActive: { color: colors.primary, fontWeight: "700" },
});
