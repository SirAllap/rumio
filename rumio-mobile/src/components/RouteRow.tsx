import { displayTitle } from "@/lib/routeText";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { formatDistance, formatElevation, formatRouteTime } from "@/lib/format";
import { tx } from "@/lib/i18n";
import type { Reason } from "@/lib/pickForDay";
import { colors, getBrandText, radius, spacing } from "@/lib/theme";
import type { RouteListItem } from "@/lib/types";

/** Why (or why not) this one: weather, drive, water… */
export function Reasons({ list, max = 4 }: { list: Reason[]; max?: number }) {
  return (
    <View style={styles.reasons}>
      {list.slice(0, max).map((r) => {
        const color = r.tone === "warn" ? colors.diffHard : r.tone === "good" ? colors.text : colors.textMuted;
        return (
          <View key={r.text} style={styles.reason}>
            <Ionicons name={r.icon as keyof typeof Ionicons.glyphMap} size={15} color={r.tone === "good" ? getBrandText() : color} />
            <Text style={[styles.reasonText, { color }]}>{r.text}</Text>
          </View>
        );
      })}
    </View>
  );
}

export const routeFacts = (r: RouteListItem) =>
  // No altitude in the file is stored as 0 m: say so rather than "flat".
  [
    formatDistance(r.distance_km),
    r.elevation_gain_m > 0 ? `+${formatElevation(r.elevation_gain_m)}` : tx("climb unknown", "desnivel sin datos"),
    formatRouteTime(r),
  ].join(" · ");

/** One route in a list: small picture, name, the three numbers and what matters about it. */
export function RouteRow({
  route,
  reasons = [],
  right,
  note,
}: {
  route: RouteListItem;
  reasons?: Reason[];
  right?: ReactNode;
  note?: string;
}) {
  const router = useRouter();
  return (
    <View style={styles.row}>
      <Pressable
        style={({ pressed }) => [styles.main, pressed && { opacity: 0.75 }]}
        onPress={() => router.push(`/route/${route.id}`)}
        accessibilityRole="button"
        accessibilityLabel={`${route.title}, ${routeFacts(route)}`}
      >
        {route.thumbnail ? (
          <Image key={route.id} recyclingKey={String(route.id)} source={{ uri: route.thumbnail }} style={styles.thumb} contentFit="cover" transition={150} />
        ) : (
          <View style={[styles.thumb, styles.empty]}>
            <Ionicons name="map-outline" size={24} color={colors.icon} />
          </View>
        )}
        <View style={styles.body}>
          <Text style={styles.title} numberOfLines={3}>
            {displayTitle(route.title)}
          </Text>
          <Text style={styles.facts}>{routeFacts(route)}</Text>
          {reasons.length ? <Reasons list={reasons} max={3} /> : null}
          {note ? <Text style={styles.note}>{note}</Text> : null}
        </View>
      </Pressable>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.lg },
  main: { flex: 1, flexDirection: "row", gap: spacing.lg },
  thumb: { width: 76, height: 76, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, backgroundColor: colors.thumb },
  empty: { alignItems: "center", justifyContent: "center" },
  body: { flex: 1, gap: 4, justifyContent: "center" },
  title: { fontSize: 16, fontWeight: "700", color: colors.text, lineHeight: 20 },
  facts: { fontSize: 13, color: colors.textMuted },
  note: { fontSize: 13, color: colors.textMuted },
  reasons: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 4 },
  reason: { flexDirection: "row", alignItems: "center", gap: 4 },
  reasonText: { fontSize: 13, fontWeight: "600" },
});
