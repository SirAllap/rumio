import { Pressable, StyleSheet, Text, View } from "react-native";

export type ProfileTab = "routes" | "completed" | "lists";

const TABS: { key: ProfileTab; label: string }[] = [
  { key: "routes", label: "Routes" },
  { key: "completed", label: "Completed" },
  { key: "lists", label: "Lists" },
];

/** Segmented control switching a profile between its Routes, Completed and Lists. */
export function ProfileTabs({
  tab,
  onChange,
}: {
  tab: ProfileTab;
  onChange: (next: ProfileTab) => void;
}) {
  return (
    <View style={styles.row}>
      {TABS.map((t) => {
        const active = tab === t.key;
        return (
          <Pressable
            key={t.key}
            style={[styles.tab, active && styles.tabActive]}
            onPress={() => onChange(t.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.label, active && styles.labelActive]}>{t.label}</Text>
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
    backgroundColor: "#f3f4f6",
    borderRadius: 10,
    padding: 4,
    marginTop: 16,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
  },
  tabActive: { backgroundColor: "#fff" },
  label: { color: "#6b7280", fontWeight: "600" },
  labelActive: { color: "#15803d" },
});
