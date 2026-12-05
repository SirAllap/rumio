import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { tx } from "@/lib/i18n";

/**
 * The route page's sections: three tabs under the cover, a bar that sticks to
 * the top while scrolling, and a tinted band under it with the section's name
 * so it's obvious which part of the page you're in.
 */

export type RouteTab = "summary" | "before" | "people";

const TABS: { key: RouteTab; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "summary", icon: "map-outline" },
  { key: "before", icon: "compass-outline" },
  { key: "people", icon: "chatbubbles-outline" },
];

export function tabLabel(t: RouteTab): string {
  return t === "summary" ? tx("Summary", "Resumen") : t === "before" ? tx("Before you go", "Antes de ir") : tx("Reviews", "Opiniones");
}

function bandText(t: RouteTab): string {
  return t === "summary"
    ? tx("The route at a glance", "La ruta de un vistazo")
    : t === "before"
      ? tx("Getting there, the day's plan and the guide", "Cómo llegar, el plan del día y la guía")
      : tx("Trail conditions, photos and reviews", "Estado del camino, fotos y opiniones");
}

export function RouteTabBar({
  value,
  onChange,
  onLayout,
}: {
  value: RouteTab;
  onChange: (t: RouteTab) => void;
  onLayout?: (y: number) => void;
}) {
  return (
    <View style={styles.wrap} onLayout={(e) => onLayout?.(e.nativeEvent.layout.y)}>
      <View style={styles.bar} accessibilityRole="tablist">
        {TABS.map(({ key }) => {
          const on = key === value;
          return (
            <Pressable
              key={key}
              onPress={() => onChange(key)}
              style={[styles.tab, on && styles.tabOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.tabText, on && styles.tabTextOn]} numberOfLines={1}>
                {tabLabel(key)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={[styles.band, value === "summary" ? styles.bandSummary : value === "before" ? styles.bandBefore : styles.bandPeople]}>
        <Ionicons
          name={TABS.find((t) => t.key === value)!.icon}
          size={14}
          color={value === "summary" ? "#8e3a1f" : value === "before" ? "#2f6b45" : "#2f5a8a"}
        />
        <Text style={[styles.bandText, value === "summary" ? styles.bandTextSummary : value === "before" ? styles.bandTextBefore : styles.bandTextPeople]}>
          {tabLabel(value).toUpperCase()} · <Text style={styles.bandSub}>{bandText(value)}</Text>
        </Text>
      </View>
    </View>
  );
}

/** The four numbers that matter, always under the title. */
export function KeyStats({ items }: { items: { label: string; value: string }[] }) {
  return (
    <View style={styles.stats}>
      {items.map((s, i) => (
        <View key={s.label} style={[styles.stat, i > 0 && styles.statSep]}>
          <Text style={styles.statValue} numberOfLines={1}>
            {s.value}
          </Text>
          <Text style={styles.statLabel} numberOfLines={1}>
            {s.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: "#f6f1e9" },
  bar: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#e8dfd2", backgroundColor: "#f6f1e9" },
  tab: { flex: 1, alignItems: "center", paddingTop: 12, paddingBottom: 9, borderBottomWidth: 3, borderBottomColor: "transparent" },
  tabOn: { borderBottomColor: "#bf4e2a" },
  tabText: { fontSize: 14, fontWeight: "700", color: "#746a5e" },
  tabTextOn: { color: "#bf4e2a", fontWeight: "800" },
  band: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 8 },
  bandSummary: { backgroundColor: "#fbf1ea" },
  bandBefore: { backgroundColor: "#e6f2ea" },
  bandPeople: { backgroundColor: "#e6eef8" },
  bandText: { flex: 1, fontSize: 11.5, fontWeight: "800", letterSpacing: 0.6 },
  bandTextSummary: { color: "#8e3a1f" },
  bandTextBefore: { color: "#2f6b45" },
  bandTextPeople: { color: "#2f5a8a" },
  bandSub: { fontWeight: "500", letterSpacing: 0 },
  stats: { flexDirection: "row", marginTop: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#e8dfd2" },
  stat: { flex: 1, alignItems: "center" },
  statSep: { borderLeftWidth: 1, borderLeftColor: "#e8dfd2" },
  statValue: { fontSize: 16, fontWeight: "800", color: "#22201d" },
  statLabel: { fontSize: 11, color: "#746a5e", marginTop: 1 },
});
