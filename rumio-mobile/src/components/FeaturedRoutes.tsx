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

  useEffect(() => {
    let alive = true;
    // Where you are: the ones within your usual drive, closest first.
    Promise.all([listRoutes({ featured: "1" }), lastKnownPos()])
      .then(([d, pos]) => {
        if (!alive) return;
        // With dogs, nothing they aren't allowed on.
        const ok = getPrefs().dogs > 0 ? d.results.filter((r) => !r.dogs?.banned) : d.results;
        if (!pos) return setRoutes(ok);
        const max = getPrefs().maxDriveMin;
        const mins = (r: RouteListItem) => driveFor(pos, r)?.min ?? Infinity;
        setRoutes(ok.filter((r) => worthFrom(pos, r, max) === "ok").sort((a, b) => mins(a) - mins(b)));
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
            <View style={styles.body}>
              <Text style={styles.name} numberOfLines={2}>
                {displayTitle(r.title)}
              </Text>
              {r.featured_blurb ? (
                <Text style={styles.blurb} numberOfLines={2}>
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
  title: { fontSize: 20, letterSpacing: -0.3, fontWeight: "800", color: colors.text },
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
  body: { padding: spacing.md, gap: 4 },
  name: { fontSize: 15, fontWeight: "800", color: colors.text },
  blurb: { fontSize: 13, color: colors.textMuted, lineHeight: 17 },
  meta: { fontSize: 13, fontWeight: "700", color: colors.text, marginTop: 2 },
});
