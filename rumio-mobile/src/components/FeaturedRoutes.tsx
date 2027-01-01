import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { listRoutes } from "@/lib/api";
import { formatDistance, formatElevation } from "@/lib/format";
import { displayTitle } from "@/lib/routeText";
import { tx, useLang } from "@/lib/i18n";
import { colors, radius, spacing } from "@/lib/theme";
import type { RouteListItem } from "@/lib/types";
import { getPrefs } from "@/lib/prefs";
import { driveFor, lastKnownPos, worthFrom } from "@/lib/useDriveTimes";

/**
 * "Emblematic routes of Andalucía": the curated, best-known trails (Caminito
 * del Rey, Los Cahorros, Río Chíllar…), each with a short blurb.
 */
export function FeaturedRoutes() {
  useLang();
  const router = useRouter();
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [nearYou, setNearYou] = useState(false);

  useEffect(() => {
    let alive = true;
    // Where you are: the ones within your usual drive, closest first.
    Promise.all([listRoutes({ featured: "1" }), lastKnownPos()])
      .then(([d, pos]) => {
        if (!alive) return;
        if (!pos) return setRoutes(d.results);
        const max = getPrefs().maxDriveMin;
        const mins = (r: RouteListItem) => driveFor(pos, r)?.min ?? Infinity;
        setNearYou(true);
        setRoutes(d.results.filter((r) => worthFrom(pos, r, max) === "ok").sort((a, b) => mins(a) - mins(b)));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (routes.length === 0) return null;
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Ionicons name="star" size={18} color="#d97706" />
        <Text style={styles.title}>{tx("Emblematic routes of Andalucía", "Rutas emblemáticas de Andalucía")}</Text>
      </View>
      <Text style={styles.sub}>
        {nearYou
          ? tx(
              "The best-known trails within your usual drive, closest first.",
              "Las rutas con más renombre a tu alcance en el día, de la más cercana a la más lejana.",
            )
          : tx("The best-known trails, hand-picked.", "Las rutas con más renombre, seleccionadas una a una.")}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {routes.map((r) => (
          <Pressable
            key={r.id}
            style={styles.card}
            onPress={() => router.push(`/route/${r.id}`)}
            accessibilityRole="button"
            accessibilityLabel={r.title}
          >
            {r.thumbnail ? (
              <Image source={{ uri: r.thumbnail }} style={styles.thumb} contentFit="cover" transition={150} />
            ) : (
              <View style={[styles.thumb, styles.thumbEmpty]}>
                <Ionicons name="map-outline" size={28} color={colors.icon} />
              </View>
            )}
            <View style={styles.badge}>
              <Ionicons name="star" size={11} color="#fff" />
              <Text style={styles.badgeText}>{tx("Emblematic", "Emblemática")}</Text>
            </View>
            <View style={styles.body}>
              <Text style={styles.name} numberOfLines={2}>
                {displayTitle(r.title)}
              </Text>
              {r.featured_blurb ? (
                <Text style={styles.blurb} numberOfLines={3}>
                  {r.featured_blurb}
                </Text>
              ) : null}
              <Text style={styles.meta}>
                {formatDistance(r.distance_km)} · +{formatElevation(r.elevation_gain_m)}
              </Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: spacing.lg, gap: 4 },
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.xl },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  sub: { fontSize: 13, color: colors.textMuted, paddingHorizontal: spacing.xl },
  row: { gap: 12, paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  card: {
    width: 250,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  thumb: { width: "100%", height: 130, backgroundColor: colors.thumb },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  badge: {
    position: "absolute",
    top: 8,
    left: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "#d97706",
  },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  body: { padding: spacing.md, gap: 4 },
  name: { fontSize: 15, fontWeight: "800", color: colors.text },
  blurb: { fontSize: 12.5, color: colors.textMuted, lineHeight: 17 },
  meta: { fontSize: 12, fontWeight: "700", color: colors.text, marginTop: 2 },
});
