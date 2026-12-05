import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { tx } from "@/lib/i18n";

/**
 * The route page's sections: three tabs under the cover. The active tab is a
 * filled pill in its section's colour (orange / green / blue) and a tinted band
 * under the bar names the section, so it's obvious where you are. A map button
 * sits next to the tabs, reachable from any section.
 *
 * Not a ScrollView sticky header: on Android a sticky header that has moved
 * doesn't get taps. The page draws a second copy of this bar pinned over the
 * list once you scroll past the first one.
 */

export type RouteTab = "summary" | "before" | "people";

const TABS: { key: RouteTab; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "summary", icon: "map-outline" },
  { key: "before", icon: "compass-outline" },
  { key: "people", icon: "chatbubbles-outline" },
];

/** Section colours: the filled tab and the band's text. Saturated on purpose (fine in both themes). */
const TINT: Record<RouteTab, string> = { summary: "#bf4e2a", before: "#2f7a4f", people: "#2f63a0" };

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
  onMap,
  pinned = false,
}: {
  value: RouteTab;
  onChange: (t: RouteTab) => void;
  /** Opens the map; no button when undefined. */
  onMap?: () => void;
  /** The copy pinned over the list while scrolling: adds a shadow. */
  pinned?: boolean;
}) {
  return (
    <View style={[styles.wrap, pinned && styles.pinned]}>
      <View style={styles.row}>
        <View style={styles.segment} accessibilityRole="tablist">
          {TABS.map(({ key, icon }) => {
            const on = key === value;
            return (
              <Pressable
                key={key}
                onPress={() => onChange(key)}
                hitSlop={4}
                style={({ pressed }) => [styles.tab, on && { backgroundColor: TINT[key] }, pressed && !on && styles.tabPressed]}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={tabLabel(key)}
              >
                <Ionicons name={icon} size={15} color={on ? "#ffffff" : "#746a5e"} />
                <Text style={[styles.tabText, on && styles.tabTextOn]} numberOfLines={1}>
                  {tabLabel(key)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {onMap ? (
          <Pressable
            onPress={onMap}
            hitSlop={4}
            style={({ pressed }) => [styles.mapBtn, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={tx("Map", "Mapa")}
          >
            <Ionicons name="map" size={18} color="#ffffff" />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.band}>
        <View style={[styles.bandDot, { backgroundColor: TINT[value] }]} />
        <Text style={[styles.bandText, { color: TINT[value] }]} numberOfLines={1}>
          {tabLabel(value).toUpperCase()} <Text style={styles.bandSub}>· {bandText(value)}</Text>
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
  wrap: { backgroundColor: "#f6f1e9", paddingTop: 8, borderBottomWidth: 1, borderBottomColor: "#e8dfd2" },
  pinned: {
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 },
  segment: { flex: 1, flexDirection: "row", backgroundColor: "#efe8dd", borderRadius: 14, padding: 4, gap: 4 },
  tab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 10,
    borderRadius: 11,
  },
  tabPressed: { backgroundColor: "#e8dfd2" },
  tabText: { fontSize: 13.5, fontWeight: "700", color: "#746a5e" },
  tabTextOn: { color: "#ffffff", fontWeight: "800" },
  mapBtn: {
    width: 46,
    height: 46,
    borderRadius: 14,
    // Not in the dark-mode palette on purpose: a dark button with a white icon in both themes.
    backgroundColor: "#1c1a17",
    alignItems: "center",
    justifyContent: "center",
  },
  band: { flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  bandDot: { width: 8, height: 8, borderRadius: 4 },
  bandText: { flex: 1, fontSize: 12, fontWeight: "800", letterSpacing: 0.6 },
  bandSub: { fontWeight: "500", letterSpacing: 0, color: "#746a5e" },
  stats: { flexDirection: "row", marginTop: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#e8dfd2" },
  stat: { flex: 1, alignItems: "center" },
  statSep: { borderLeftWidth: 1, borderLeftColor: "#e8dfd2" },
  statValue: { fontSize: 16, fontWeight: "800", color: "#22201d" },
  statLabel: { fontSize: 11, color: "#746a5e", marginTop: 1 },
});
