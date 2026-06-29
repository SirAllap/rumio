import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, radius, spacing } from "@/lib/theme";

export interface ProfileTabItem<K extends string = string> {
  key: K;
  label: string;
  /** Optional count rendered in parentheses, e.g. "Lists (3)". */
  count?: number;
}

/**
 * Segmented control over an arbitrary set of profile tabs. Each screen supplies
 * its own tab keys (e.g. routes/lists/planned on the self profile,
 * routes/completed/lists on a public one), so the key type is generic.
 */
export function ProfileTabs<K extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: ProfileTabItem<K>[];
  active: K;
  onChange: (next: K) => void;
}) {
  return (
    <View style={styles.row}>
      {tabs.map((t) => {
        const selected = active === t.key;
        const label = t.count != null ? `${t.label} (${t.count})` : t.label;
        return (
          <Pressable
            key={t.key}
            style={[styles.tab, selected && styles.tabActive]}
            onPress={() => onChange(t.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
          >
            <Text
              style={[styles.label, selected && styles.labelActive]}
              numberOfLines={1}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignSelf: "stretch",
    backgroundColor: colors.chipBg,
    borderRadius: radius.md,
    padding: spacing.xs,
    marginTop: spacing.xl,
  },
  tab: {
    flex: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.sm,
    alignItems: "center",
  },
  tabActive: { backgroundColor: colors.surface },
  label: { color: colors.textFaint, fontWeight: "600", fontSize: 13 },
  labelActive: { color: colors.primary },
});
