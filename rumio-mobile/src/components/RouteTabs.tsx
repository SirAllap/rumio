import { Pressable, StyleSheet, Text, View } from "react-native";

import { tx } from "@/lib/i18n";

/**
 * The route page's sections, as three tabs under its facts.
 *
 * Not a ScrollView sticky header: on Android a sticky header that has moved
 * doesn't get taps. The page draws a second copy of this bar pinned over the
 * list once you scroll past the first one.
 */

export type RouteTab = "summary" | "before" | "people";

const TABS: RouteTab[] = ["summary", "before", "people"];

export function tabLabel(t: RouteTab): string {
  return t === "summary" ? tx("The route", "La ruta") : t === "before" ? tx("Before you go", "Antes de ir") : tx("Reviews", "Opiniones");
}

export function RouteTabBar({
  value,
  onChange,
  pinned = false,
}: {
  value: RouteTab;
  onChange: (t: RouteTab) => void;
  /** The copy pinned over the list while scrolling: adds a shadow. */
  pinned?: boolean;
}) {
  return (
    <View style={[styles.wrap, pinned && styles.pinned]} accessibilityRole="tablist">
      {TABS.map((key) => {
        const on = key === value;
        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            style={({ pressed }) => [styles.tab, on && styles.tabOn, pressed && { opacity: 0.6 }]}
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
  );
}

/** The numbers that matter, always under the title. */
export function KeyStats({ items }: { items: { label: string; value: string }[] }) {
  return (
    <View style={styles.stats}>
      {items.map((s, i) => (
        <View key={s.label} style={[styles.stat, i > 0 && styles.statSep, i === items.length - 1 && { flex: 1.3 }]}>
          <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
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
  wrap: { flexDirection: "row", paddingHorizontal: 16, backgroundColor: "#f6f1e9", borderBottomWidth: 1, borderBottomColor: "#e8dfd2" },
  pinned: { shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  tab: { flex: 1, minHeight: 50, alignItems: "center", justifyContent: "center", borderBottomWidth: 3, borderBottomColor: "transparent" },
  tabOn: { borderBottomColor: "#bf4e2a" },
  tabText: { fontSize: 15, fontWeight: "600", color: "#746a5e" },
  tabTextOn: { color: "#22201d", fontWeight: "800" },
  stats: { flexDirection: "row", marginTop: 18 },
  stat: { flex: 1 },
  statSep: { borderLeftWidth: 1, borderLeftColor: "#e8dfd2", paddingLeft: 12 },
  statValue: { fontSize: 19, fontWeight: "800", color: "#22201d" },
  statLabel: { fontSize: 13, color: "#746a5e", marginTop: 1 },
});
