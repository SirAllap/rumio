import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { getPopularRoutes } from "@/lib/api";
import { formatDistance } from "@/lib/format";
import type { RouteListItem } from "@/lib/types";
import { tx } from "@/lib/i18n";

export function PopularRoutes() {
  const router = useRouter();
  const [routes, setRoutes] = useState<RouteListItem[]>([]);

  useEffect(() => {
    let active = true;
    getPopularRoutes()
      .then((r) => active && setRoutes(r))
      .catch(() => active && setRoutes([]));
    return () => {
      active = false;
    };
  }, []);

  if (routes.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.titleRow}>
        <Ionicons name="flame" size={16} color="#15803d" />
        <Text style={styles.title}>{tx("Popular routes", "Rutas populares")}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {routes.map((r) => (
          <Pressable accessibilityRole="button"
            key={r.id}
            style={styles.card}
            onPress={() => router.push(`/route/${r.id}`)}
          >
            <View style={styles.thumb}>
              {r.thumbnail ? (
                <Image source={{ uri: r.thumbnail }} style={styles.thumbImg} />
              ) : (
                <Ionicons name="map-outline" size={22} color="#9ca3af" />
              )}
            </View>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {r.title}
            </Text>
            <Text style={styles.cardMeta}>{formatDistance(r.distance_km)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 6 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  title: { fontSize: 16, fontWeight: "700", color: "#111827" },
  card: { width: 150, marginRight: 12 },
  thumb: {
    height: 90,
    borderRadius: 10,
    backgroundColor: "#f3f4f6",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  thumbImg: { width: "100%", height: "100%" },
  cardTitle: { marginTop: 6, fontWeight: "600", color: "#111827" },
  cardMeta: { fontSize: 12, color: "#6b7280" },
});
