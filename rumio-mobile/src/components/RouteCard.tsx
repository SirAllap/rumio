import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { StarsDisplay } from "@/components/Stars";
import { formatDistance, formatDuration, formatElevation } from "@/lib/format";
import { DIFFICULTY_LABELS, type RouteListItem } from "@/lib/types";

export function RouteCard({ route }: { route: RouteListItem }) {
  return (
    <Link href={`/route/${route.id}`} asChild>
      <Pressable
        style={styles.card}
        accessibilityRole="link"
        accessibilityLabel={`${route.title}, ${formatDistance(
          route.distance_km
        )}, ${DIFFICULTY_LABELS[route.difficulty] ?? route.difficulty}`}
      >
        <View style={styles.thumb}>
          {route.thumbnail ? (
            <Image source={{ uri: route.thumbnail }} style={styles.thumbImg} contentFit="cover" />
          ) : (
            <Ionicons name="map-outline" size={36} color="#9ca3af" />
          )}
        </View>
        <View style={styles.body}>
          <View style={styles.badges}>
            <Text style={styles.badge}>{DIFFICULTY_LABELS[route.difficulty] ?? route.difficulty}</Text>
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {route.title}
          </Text>
          <View style={styles.authorRow}>
            <Text style={styles.author}>by {route.user}</Text>
            {route.rating_avg != null && (
              <StarsDisplay value={route.rating_avg} count={route.rating_count} size={12} />
            )}
          </View>
          <View style={styles.stats}>
            <Text style={styles.stat}>
              <Ionicons name="navigate-outline" size={13} /> {formatDistance(route.distance_km)}
            </Text>
            <Text style={styles.stat}>
              <Ionicons name="trending-up-outline" size={13} /> {formatElevation(route.elevation_gain_m)}
            </Text>
            <Text style={styles.stat}>
              <Ionicons name="time-outline" size={13} /> {formatDuration(route.duration_min)}
            </Text>
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    overflow: "hidden",
    marginBottom: 12,
  },
  thumb: {
    height: 140,
    backgroundColor: "#f1f5f0",
    alignItems: "center",
    justifyContent: "center",
  },
  thumbImg: { width: "100%", height: "100%" },
  body: { padding: 12, gap: 4 },
  badges: { flexDirection: "row" },
  badge: {
    fontSize: 11,
    fontWeight: "600",
    color: "#15803d",
    backgroundColor: "#dcfce7",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: "hidden",
  },
  title: { fontSize: 16, fontWeight: "700", color: "#111827" },
  author: { fontSize: 12, color: "#6b7280" },
  authorRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  stats: { flexDirection: "row", gap: 14, marginTop: 4 },
  stat: { fontSize: 13, color: "#4b5563" },
});
