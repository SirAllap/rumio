import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { getNearbyRoutes } from "@/lib/api";
import { formatDistance, formatElevation } from "@/lib/format";
import { tx } from "@/lib/i18n";
import { provinceLabel, regionLabel } from "@/lib/regions";
import { colors, radius, spacing } from "@/lib/theme";
import type { RouteListItem } from "@/lib/types";

/** "More routes nearby": a compact horizontal strip, so it doesn't bury the page. */
export function NearbyRoutes({ routeId }: { routeId: number }) {
  const router = useRouter();
  const [routes, setRoutes] = useState<RouteListItem[]>([]);

  useEffect(() => {
    let active = true;
    getNearbyRoutes(routeId)
      .then((r) => active && setRoutes(r.filter((x) => x.id !== routeId)))
      .catch(() => active && setRoutes([]));
    return () => {
      active = false;
    };
  }, [routeId]);

  if (routes.length === 0) return null;

  return (
    <View>
      <Text style={styles.title}>{tx("More routes nearby", "Más rutas cerca")}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {routes.map((r) => {
          const place = provinceLabel(r.province) || regionLabel(r.region);
          return (
            <Pressable
              key={r.id}
              style={styles.card}
              onPress={() => router.push(`/route/${r.id}`)}
              accessibilityRole="link"
              accessibilityLabel={r.title}
            >
              <View style={styles.thumb}>
                {r.thumbnail ? (
                  <Image source={{ uri: r.thumbnail }} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : (
                  <Ionicons name="map-outline" size={28} color={colors.icon} />
                )}
              </View>
              <View style={styles.body}>
                <Text style={styles.name} numberOfLines={2}>
                  {r.title}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {formatDistance(r.distance_km)}
                  {r.elevation_gain_m > 0 ? ` · +${formatElevation(r.elevation_gain_m)}` : ""}
                  {place ? ` · ${place}` : ""}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: "700", color: colors.text, marginTop: 18, marginBottom: spacing.sm },
  row: { gap: spacing.md, paddingRight: spacing.lg },
  card: {
    width: 220,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  thumb: {
    height: 120,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.thumb,
  },
  body: { padding: spacing.md, gap: 4 },
  name: { fontSize: 14, fontWeight: "700", color: colors.text },
  meta: { fontSize: 12, color: colors.textMuted },
});
